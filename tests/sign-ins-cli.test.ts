import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { hostname, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { Pool } from "pg";
import { look, type Places } from "../apps/cli/look";
import {
  codeIn,
  createClients,
  findForm,
  machinePage,
  visible,
} from "./clients";
import { OWNER } from "./fake-clerk";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { type LocalStack, startLocalStack } from "./local-stack";

// An agent on a machine, from its side: the compiled CLI in a home folder of
// its own, the production build of the site, and the owner in a browser. For
// sudo, Docker and other users there are stand-ins. Nothing here looks at this
// machine's own sign-in, or at anything else outside the test's folder.

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
/** Only a `sudo` that asks for a password, or one that doesn't. The CLI needs nothing else from the path. */
let standIns: { asks: string; asksNothing: string };

beforeAll(async () => {
  stack = await startLocalStack({ linear: LINEAR_APP });
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
  await clients.connectLinear(clients.createBrowser(OWNER));
  standIns = {
    asks: await clients.standInSudo(),
    asksNothing: await clients.standInSudo(true),
  };
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

beforeEach(async () => {
  await database.query(
    "truncate activity, approvals, agents, machines, machine_requests, wrong_machine_codes cascade",
  );
});

const owner = () => clients.createBrowser(OWNER);
const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const count = async (table: string): Promise<number> =>
  (await database.query(`select count(*)::int as n from ${table}`)).rows[0].n;
const see = async (path: string) =>
  visible(await (await owner().open(path)).text()).replaceAll("<!-- -->", "");
/** What a page says, without its elements. */
const wordsOf = (page: string) =>
  page
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replaceAll("’", "'");

/** The user that the tests run as, which the CLI finds too. */
const ME = userInfo().username;

type Machine = Awaited<ReturnType<typeof clients.createMachine>>;

/**
 * A user on a machine of its own: a home folder with nobody next to it. `on`
 * is the machine, for another user next to one that's there.
 */
async function user(
  name = "claude",
  {
    on,
    sudo = standIns.asks,
    env = {},
  }: { on?: string; sudo?: string; env?: Record<string, string> } = {},
) {
  const machineFolder = on ?? (await mkdtemp(join(stack.folder, "boris-")));
  const home = join(machineFolder, name);
  await mkdir(home, { recursive: true });
  const machine = await clients.createMachine({
    home,
    env: { PATH: sudo, ...env },
  });
  return Object.assign(machine, { machineFolder });
}

/** What's saved for a user, as text. Empty when there's nothing. */
const savedBy = (machine: Machine) =>
  readFile(machine.loginFile, "utf8").catch(() => "");

/** The owner's page for the agent that shows this code. */
async function pageFor(code: string) {
  const path = await clients.enterCode(code);
  expect(path).toMatch(/^\/agents\/add\/[0-9a-f-]{36}$/);
  return { path, page: await see(path) };
}

/** Presses Allow on that page, with the first preset and what's changed here. Returns what the page says then. */
async function allow(code: string, fields: Record<string, string> = {}) {
  const { path } = await pageFor(code);
  const { response } = await owner().submit(path, ">Allow<", fields);
  return wordsOf(await see(response.headers.get("location") ?? ""));
}

async function deny(code: string) {
  const { path } = await pageFor(code);
  const { response } = await owner().submit(path, ">Don&#x27;t allow<");
  return wordsOf(await see(response.headers.get("location") ?? ""));
}

/** Runs `agent add`, and `answer` once the code appears. */
async function add(
  machine: Machine,
  name: string,
  answer: (code: string) => unknown = (code) => allow(code),
  flags = ["--machine", "boris", "--app", stack.app],
) {
  const added = await machine.addAgent(name, answer, flags);
  return { ...added, code: codeIn(added.stdout) ?? "" };
}

/** An agent that's in, on a machine of its own, with Linear's reads on Allow and its writes on Ask. */
async function agentIn(name = "claude-code") {
  const machine = await user();
  const added = await add(machine, name, (code) =>
    allow(code, { "reads:linear": "allow", "writes:linear": "ask" }),
  );
  if (added.exitCode !== 0) throw new Error(added.stderr + added.stdout);
  const { rows } = await database.query(
    "select agent_id from agent_sign_ins where name = $1",
    [name],
  );
  return Object.assign(machine, { agentId: String(rows[0].agent_id) });
}

const whoIs = async (token: string) => {
  const response = await fetch(`${stack.app}/api/who`, {
    headers: { authorization: `Bearer ${token}` },
  });
  return response.ok ? response.json() : response.status;
};

test("an agent on a machine of its own asks, the owner picks what it may do, and it's in with a sign-in of its own", async () => {
  const machine = await user();
  let [page, outcome, savedWhileItWaits] = ["", "", [""]];
  let rowsBeforeAllow = -1;
  const added = await add(machine, "claude-code", async (code) => {
    ({ page } = await pageFor(code));
    rowsBeforeAllow = (await count("agents")) + (await count("agent_sign_ins"));
    savedWhileItWaits = await readdir(dirname(machine.loginFile));
    outcome = await allow(code, {
      "reads:linear": "allow",
      "writes:linear": "ask",
    });
  });

  expect(added.stderr).toBe("");
  expect(added.exitCode).toBe(0);
  const { code } = added;
  expect(added.stdout).toMatch(
    new RegExp(
      `^Looking at this machine\\. Nothing is changed yet\\.
  note  It asks sudo whether it would run a command without a password
        \\("sudo -n true"\\)\\. Some machines write that down as an attempt\\.
  Agent    claude-code
  Machine  boris
  User     ${ME}(, in a container)?

Its owner opens this link and chooses what it may do:
  ${stack.app}/device\\?user_code=${code}
Check that the page shows this code: ${code}
Waiting for the owner to allow it\\.\\.\\.
claude-code on boris is in\\.
$`,
    ),
  );

  // The page says what the agent says of itself, as a claim, and by whom it was checked.
  const words = wordsOf(page);
  for (const shown of [
    "Add an agent",
    "claude-code",
    `Says it's the CLI on boris, as ${ME}`,
    "Did you just start this? If someone sent you the code, don't allow it.",
    "All of this is what its own CLI says",
    "It calls itself claude-code",
    "Machine boris",
    `Runs as ${ME}`,
    `Code ${code}`,
    "Its CLI found no way, less than a minute ago",
  ]) {
    expect(words).toContain(shown);
  }
  for (const never of ["can't", "cannot", "There is one with this name"]) {
    expect(words).not.toContain(never);
  }
  // Nothing was saved about it before the owner's Allow, there or here.
  expect(rowsBeforeAllow).toBe(0);
  expect(savedWhileItWaits).not.toContain("login.json");
  expect(outcome).toContain("It's in");

  const saved = JSON.parse(await savedBy(machine));
  expect(saved).toEqual({
    app: stack.app,
    token: expect.stringMatching(/^ata_[\w-]{43}$/),
    agent: "claude-code",
  });
  expect(await readdir(dirname(machine.loginFile))).toEqual(["login.json"]);
  const everything = JSON.stringify(
    await Promise.all(
      ["machine_requests", "agent_sign_ins", "agents", "machines"].map(
        async (table) => (await database.query(`select * from ${table}`)).rows,
      ),
    ),
  );
  expect(everything).toContain(hashOf(saved.token));
  for (const place of [everything, stack.log(), page, added.stdout]) {
    expect(place).not.toContain(saved.token);
  }
  expect(await count("machines")).toBe(0);

  // From here on, everything under this user is that agent, with what the owner picked.
  expect(await machine.run("who")).toEqual({
    exitCode: 0,
    stderr: "",
    stdout: `This call is from claude-code on boris, as ${ME}.\n`,
  });
  const read = await machine.run("linear", "list-my-issues", "--limit", "1");
  expect(read.exitCode).toBe(0);
  const { rows } = await database.query(
    "select via, machine_id, agent_id is not null as is_agent from activity",
  );
  expect(rows).toEqual([{ via: "cli", machine_id: null, is_agent: true }]);
  // Linear only: nothing else is in its list.
  const help = await machine.run("--help");
  expect(help.stdout).toContain("linear (");
  expect(help.stdout).not.toContain("vercel (");
  // It's an agent like any other on the owner's pages, and what's next to its name is what it says.
  const list = wordsOf(await see("/agents"));
  expect(list).toContain(`Says it's the CLI on boris, as ${ME}`);
  expect(list).toContain("What's next to it is what it says about itself.");
  // Without a network name of its own, the hostname. It says how to change that.
  const other = await user("codex");
  const asked = await add(other, "codex", deny, ["--app", stack.app]);
  expect(asked.stdout).toContain(
    `  Machine  ${hostname()}   (to call it something else: --machine <name>)\n`,
  );
}, 60_000);

test("the owner's no leaves everything as it was, and the command says so", async () => {
  const machine = await user();
  let outcome = "";
  const added = await add(machine, "claude-code", async (code) => {
    outcome = await deny(code);
  });
  expect(outcome).toContain("Nothing was allowed");
  expect(added.exitCode).toBe(1);
  expect(added.stderr).toBe(
    "signed_out: Its owner chose not to allow claude-code.\n",
  );
  expect(await readdir(dirname(machine.loginFile))).toEqual([]);
  expect(await count("agents")).toBe(0);
  expect((await machine.run("who")).stdout).toBe(
    `Nobody is signed in on this machine.
  For an agent   agent-tools agent add <name>
  For yourself   agent-tools login
`,
  );
  // "No match" on the page with the code ends it too.
  const second = await add(machine, "claude-code", (code) =>
    owner().submit(`/device?user_code=${code}`, 'name="matches"', {
      matches: "no",
    }),
  );
  expect(second.stderr).toBe(
    "signed_out: Its owner chose not to allow claude-code.\n",
  );
}, 40_000);

test("where the owner's own sign-in is saved, the command says so first, and only the owner's Allow puts the agent's in its place", async () => {
  const machine = await user("mike");
  const login = await machine.login();
  expect(login.exitCode).toBe(0);
  const owners = await savedBy(machine);
  const ownersToken: string = JSON.parse(owners).token;
  expect(ownersToken).toStartWith("atm_");

  const told = `  note  The owner's own sign-in is saved here, in ${machine.loginFile}.
        claude's takes its place once the owner allows it, and not before.
        The owner's still works after that, for whoever kept a copy.
        Only the owner can end it: ${stack.app}/machines

Its owner opens this link`;

  // The owner says no: nothing here changed, and a call is still the owner's.
  let [page, whileItWaits] = ["", ""];
  const refused = await add(machine, "claude", async (code) => {
    ({ page } = await pageFor(code));
    whileItWaits = await savedBy(machine);
    await deny(code);
  });
  expect(refused.exitCode).toBe(1);
  expect(refused.stdout).toContain(told);
  expect(whileItWaits).toBe(owners);
  expect(await savedBy(machine)).toBe(owners);
  expect(await readdir(dirname(machine.loginFile))).toEqual(["login.json"]);
  expect((await machine.run("who")).stdout).toBe(
    `This call is from the owner, on ${hostname()}.\n`,
  );
  // The owner sees that it can read their sign-in there, and which one.
  const words = wordsOf(page);
  expect(words).toContain("It can read a sign-in of yours there");
  expect(words).toContain(`The one called ${hostname()} .`);

  // The owner allows it: now the agent's is saved, and the command says what's still open.
  const added = await add(machine, "claude");
  expect(added.stderr).toBe("");
  expect(added.stdout).toContain(told);
  expect(added.stdout).toEndWith(
    `claude on boris is in.
The owner's sign-in that was saved here still works. To end it: ${stack.app}/machines
`,
  );
  const saved = JSON.parse(await savedBy(machine));
  expect(saved).toMatchObject({ agent: "claude" });
  expect(saved.token).toStartWith("ata_");
  expect((await machine.run("who")).stdout).toBe(
    `This call is from claude on boris, as ${ME}.\n`,
  );
  // The old one is as valid as it was, until the owner signs it out.
  expect(await whoIs(ownersToken)).toEqual({
    is: "owner",
    machine: hostname(),
  });
  const { rows } = await database.query(
    "select read_machine_ids = array(select id from machines) as reads_the_owners from agent_sign_ins",
  );
  expect(rows).toEqual([{ reads_the_owners: true }]);

  // Asking again with its name shows the owner the one that's there. Until they allow it, that one works.
  let again = "";
  const next = await add(machine, "claude", async (code) => {
    again = wordsOf((await pageFor(code)).page);
    expect((await machine.run("who")).exitCode).toBe(0);
    await allow(code);
  });
  expect(next.stdout).toContain(
    `  note  claude has a sign-in here already. It works until the owner allows
        this one. Then it ends, and they pick again what the agent may do.`,
  );
  expect(again).toContain(
    "There is one with this name on this machine already",
  );
  expect(again).toContain("that one is disconnected");
  expect(await whoIs(saved.token)).toBe(401);
  expect(await count("agents")).toBe(2);
  expect(await count("agent_sign_ins")).toBe(1);
}, 60_000);

const AS_CLAUDE =
  "signed_out: claude has no sign-in that works on this machine. Run: agent-tools agent add claude. Its owner then has to allow it.\n";
const NOT_A_NAME = (from: string) =>
  `invalid_input: ${from} has to name an agent: lower-case letters, digits and dashes, at most 40. Nothing was done.\n`;

test("a call that names an agent never uses the owner's sign-in, whatever is wrong with the agent's", async () => {
  const machine = await user("mike");
  expect((await machine.login()).exitCode).toBe(0);
  const owners = await savedBy(machine);
  const named = await user("mike", {
    on: machine.machineFolder,
    env: { AGENT_TOOLS_AGENT: "claude" },
  });

  // Without a name, it's the owner, as it always was.
  expect((await machine.run("linear", "list-my-issues")).exitCode).toBe(0);
  expect(await count("activity")).toBe(1);

  const commands = [
    ["linear", "list-my-issues"],
    ["linear", "comment-on-issue", "--issue", "ENG-18", "--body", "Hi"],
    ["linear"],
    ["status"],
    ["who"],
    ["serve"],
    ["answer", crypto.randomUUID()],
    ["home-connection", "status"],
  ];
  for (const command of commands) {
    // By the flag, and by the setting of the agent's app.
    for (const ran of [
      await machine.run("--as", "claude", ...command),
      await machine.run("--as=claude", ...command),
      await named.run(...command),
    ]) {
      expect([command, ran]).toEqual([
        command,
        { exitCode: 1, stdout: "", stderr: AS_CLAUDE },
      ]);
    }
  }
  // A file that has claude's name next to the owner's token. This CLI never
  // writes one, and a named call doesn't take it either: the token isn't an agent's.
  await writeFile(
    machine.loginFile,
    JSON.stringify({ ...JSON.parse(owners), agent: "claude" }),
  );
  for (const command of commands) {
    for (const ran of [
      await machine.run("--as", "claude", ...command),
      await named.run(...command),
    ]) {
      expect([command, ran]).toEqual([
        command,
        { exitCode: 1, stdout: "", stderr: AS_CLAUDE },
      ]);
    }
  }
  // Without a name it's whose the token is, and the CLI says that the file is wrong.
  const marked = await machine.run("who");
  expect(marked.stdout).toStartWith("This call is from the owner, on ");
  expect(marked.stdout).toEndWith(
    "It isn't from claude: the sign-in here is the owner's.\n",
  );
  await writeFile(machine.loginFile, owners);

  // It says its release, and then the same.
  const version = await named.run("version");
  expect(version.stderr).toBe(AS_CLAUDE);
  expect(version.exitCode).toBe(1);
  // Signing in as the owner isn't for an agent.
  const login = await named.run("login", "--app", stack.app);
  expect(login).toEqual({
    exitCode: 1,
    stdout: "",
    stderr:
      "invalid_input: login signs this machine in as its owner, and this call is from claude. Nothing was done. For claude: agent-tools agent add claude\n",
  });
  // What needs no sign-in works, as on a machine that's signed out.
  expect((await named.run("--help")).exitCode).toBe(0);
  expect((await machine.run("--as", "claude", "--help")).exitCode).toBe(0);

  // A name that's set but isn't one is an error, and never "no name".
  for (const name of ["", " ", "Claude", "claude code", "-x", "a".repeat(41)]) {
    const bySetting = await user("mike", {
      on: machine.machineFolder,
      env: { AGENT_TOOLS_AGENT: name },
    });
    for (const command of [["linear", "list-my-issues"], ["who"], ["--help"]]) {
      expect([name, await bySetting.run(...command)]).toEqual([
        name,
        { exitCode: 1, stdout: "", stderr: NOT_A_NAME("AGENT_TOOLS_AGENT") },
      ]);
    }
    expect([name, await machine.run("--as", name, "who")]).toEqual([
      name,
      { exitCode: 1, stdout: "", stderr: NOT_A_NAME("--as") },
    ]);
  }
  expect(await machine.run("--as")).toEqual({
    exitCode: 1,
    stdout: "",
    stderr: NOT_A_NAME("--as"),
  });

  // The flag only counts in front. Anywhere else it would name nobody, and the
  // call would go out as the owner's. So it ends there, before anything is sent.
  const lastSeen = async () =>
    (await database.query("select last_seen_at from machines")).rows[0]
      .last_seen_at;
  const seen = await lastSeen();
  const late = (...right: string[]) => ({
    exitCode: 1,
    stdout: "",
    stderr: `invalid_input: --as goes before the command: agent-tools --as ${right.join(" ")}\nNothing was sent.\n`,
  });
  const tooLate: [string[], string[]][] = [
    [
      ["who", "--as", "claude"],
      ["claude", "who"],
    ],
    [
      ["who", "--as=claude"],
      ["claude", "who"],
    ],
    [
      ["status", "--as", "claude"],
      ["claude", "status"],
    ],
    [
      ["version", "--as=claude"],
      ["claude", "version"],
    ],
    [
      ["linear", "list-my-issues", "--as", "claude"],
      ["claude", "linear", "list-my-issues"],
    ],
    [
      ["linear", "--as", "claude", "list-my-issues"],
      ["claude", "linear", "list-my-issues"],
    ],
    [
      ["answer", "--as=claude", "abc"],
      ["claude", "answer", "abc"],
    ],
    [
      ["agent", "add", "codex", "--as", "claude"],
      ["claude", "agent", "add", "codex"],
    ],
    [
      ["serve", "--as", "claude"],
      ["claude", "serve"],
    ],
    // Without a name that could be one, it says where a name goes.
    [
      ["who", "--as"],
      ["<name>", "who"],
    ],
    [
      ["who", "--as", "Not-A-Name"],
      ["<name>", "who"],
    ],
    [
      ["who", "--as="],
      ["<name>", "who"],
    ],
    // One in front doesn't make a second one right.
    [
      ["--as", "claude", "who", "--as", "codex"],
      ["codex", "who"],
    ],
  ];
  for (const [command, right] of tooLate) {
    expect([command, await machine.run(...command)]).toEqual([
      command,
      late(...right),
    ]);
  }
  expect(await lastSeen()).toEqual(seen);
  // The words of a command that's half typed are only completed, and sent as nobody.
  expect((await machine.run("complete", "who", "--as")).exitCode).toBe(0);

  // A call that names one agent doesn't add another.
  for (const ran of [
    await machine.run("--as", "claude", "agent", "add", "codex"),
    await named.run("agent", "add", "codex", "--app", stack.app),
  ]) {
    expect(ran).toEqual({
      exitCode: 1,
      stdout: "",
      stderr:
        "invalid_input: This call is from claude, so it can't add codex. Nothing was done.\n",
    });
  }

  // Nothing of all that was a call, asked for anything, or changed what's saved.
  expect(await count("activity")).toBe(1);
  // Only the owner's own, from the start.
  expect(await count("machine_requests")).toBe(1);
  expect(await count("agents")).toBe(0);
  expect(await savedBy(machine)).toBe(owners);
}, 120_000);

test("an agent's own sign-in is only for the agent that it names, and the flag wins over the setting", async () => {
  const machine = await agentIn("claude");
  const folder = machine.machineFolder;
  const who = `This call is from claude on boris, as ${ME}.\n`;
  const asCodex =
    "signed_out: codex has no sign-in that works on this machine. Run: agent-tools agent add codex. Its owner then has to allow it.\n";
  const withSetting = (name: string) =>
    user("claude", { on: folder, env: { AGENT_TOOLS_AGENT: name } });

  // Everything under its user is that agent, with or without its name.
  expect((await machine.run("who")).stdout).toBe(who);
  expect((await machine.run("--as", "claude", "who")).stdout).toBe(who);
  expect((await (await withSetting("claude")).run("who")).stdout).toBe(who);
  // Another agent's name never gets it.
  expect(await machine.run("--as", "codex", "who")).toEqual({
    exitCode: 1,
    stdout: "",
    stderr: asCodex,
  });
  expect((await (await withSetting("codex")).run("who")).stderr).toBe(asCodex);
  // The flag wins, both ways.
  const settingSaysCodex = await withSetting("codex");
  expect((await settingSaysCodex.run("--as", "claude", "who")).stdout).toBe(
    who,
  );
  const settingSaysClaude = await withSetting("claude");
  expect((await settingSaysClaude.run("--as", "codex", "who")).stderr).toBe(
    asCodex,
  );

  // A sign-in that can't be read is as good as none: the agent hears how it gets one.
  const saved = await savedBy(machine);
  for (const broken of [saved.slice(0, 20), "{}", ""]) {
    await writeFile(machine.loginFile, broken);
    expect((await machine.run("--as", "claude", "who")).stderr).toBe(AS_CLAUDE);
  }
  await writeFile(machine.loginFile, saved);
  await chmod(machine.loginFile, 0o000);
  expect((await machine.run("--as", "claude", "who")).stderr).toBe(AS_CLAUDE);
  await chmod(machine.loginFile, 0o600);

  // One that says it's another agent than the app knows: the app goes by the token alone.
  await writeFile(
    machine.loginFile,
    JSON.stringify({ ...JSON.parse(saved), agent: "codex" }),
  );
  expect((await machine.run("--as", "codex", "who")).stdout).toBe(who);
}, 60_000);

test("a sign-in that's refused stays where it is, and the agent hears how it gets a new one", async () => {
  const machine = await agentIn();
  const saved = await savedBy(machine);
  const signedOut =
    "signed_out: claude-code has no sign-in that works on this machine. Run: agent-tools agent add claude-code. Its owner then has to allow it.\n";
  // As when the version before this one serves for a while: it knows no such sign-in.
  await database.query(
    "update agent_sign_ins set token_hash = 'x' || token_hash",
  );
  for (const command of [["linear", "list-my-issues"], ["who"], ["status"]]) {
    const ran = await machine.run(...command);
    expect([command, ran]).toEqual([
      command,
      { exitCode: 1, stdout: "", stderr: signedOut },
    ]);
  }
  expect(await savedBy(machine)).toBe(saved);
  // And it works again when that's over.
  await database.query(
    "update agent_sign_ins set token_hash = substr(token_hash, 2)",
  );
  expect((await machine.run("who")).exitCode).toBe(0);

  // The owner disconnects it: out from its next call, and nothing lets that sign-in back in.
  const path = `/agents/${machine.agentId}`;
  await owner().submit(path, ">Disconnect<");
  expect(await machine.run("linear", "list-my-issues")).toEqual({
    exitCode: 1,
    stdout: "",
    stderr: signedOut,
  });
  expect(await savedBy(machine)).toBe(saved);
  expect(await count("agent_sign_ins")).toBe(0);
  const page = await see(path);
  const words = wordsOf(page);
  expect(words).toContain("It's out, and its sign-in is gone");
  expect(words).toContain("agent-tools agent add claude-code");
  expect(words).toContain("Its old one never works again.");
  expect(page).not.toContain(">Let it back in<");
  expect(() => findForm(page, ">Allow<")).toThrow("No form");

  // It asks again, and is a new agent.
  const back = await add(machine, "claude-code");
  expect(back.exitCode).toBe(0);
  expect(await savedBy(machine)).not.toBe(saved);
  expect((await machine.run("who")).exitCode).toBe(0);
  expect(await whoIs(JSON.parse(saved).token)).toBe(401);
}, 60_000);

/** Reads what a command prints as errors until `pattern` is there. */
async function untilSaid(
  child: ReturnType<Machine["start"]>,
  pattern: RegExp,
): Promise<RegExpMatchArray> {
  let stderr = "";
  for await (const chunk of child.stderr) {
    stderr += Buffer.from(chunk).toString();
    const found = stderr.match(pattern);
    if (found) return found;
  }
  throw new Error(`It ended without saying so: ${stderr}`);
}

/** Presses a button for a request on the Approvals page. */
async function press(button: "Approve" | "Deny", id: string) {
  const browser = owner();
  const page = await (await browser.open("/approvals")).text();
  const { hidden } = findForm(page, `>${button}<`, id);
  const body = new FormData();
  for (const [name, value] of hidden) body.append(name, value);
  await browser.open("/approvals", { method: "POST", body });
}

const COMMENT = (issue: string) => [
  ...["linear", "comment-on-issue", "--issue", issue],
  ...["--body", "Hello Ada", "--confirm"],
];
const WAITS = /To get the answer later: agent-tools answer ([0-9a-f-]{36})\n/;

const statuses = async () =>
  (
    await database.query("select status from approvals order by created_at")
  ).rows.map(({ status }) => status);

const commentsOn = async (machine: Machine, issue: string) =>
  JSON.parse(
    (await machine.run("linear", "get-issue", "--issue", issue)).stdout,
  ).issue.commentCount;

test("a call on Ask waits for the owner, says how to get the answer later, and runs once", async () => {
  const machine = await agentIn();
  const child = machine.start(COMMENT("ENG-18"));
  const [said, request = ""] = await untilSaid(child, WAITS);
  expect(said).toBeTruthy();
  expect(await statuses()).toEqual(["waiting"]);
  expect(await commentsOn(machine, "ENG-18")).toBe(0);
  // The owner sees it in Approvals as from any agent, and says yes.
  const approvals = wordsOf(await see("/approvals"));
  expect(approvals).toContain("claude-code");
  expect(approvals).toContain("Hello Ada");
  // Where they decide, what the agent says about itself is marked as that: in
  // the list and on the request. An agent of Clerk's has a proven address there.
  const SAYS = `claude-code says it's the CLI on boris, as ${ME}`;
  expect(approvals.split(SAYS).length - 1).toBe(2);
  expect(wordsOf(await see(`/approvals/${request}`))).toContain(SAYS);
  await press("Approve", request);

  const stdout = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  expect(JSON.parse(stdout)).toMatchObject({
    issue: { identifier: "ENG-18" },
  });
  expect(await commentsOn(machine, "ENG-18")).toBe(1);
  // The answer is still there for whoever asks again, and asking runs nothing.
  const later = await machine.run("answer", request);
  expect(later.exitCode).toBe(0);
  expect(JSON.parse(later.stdout)).toMatchObject({
    issue: { identifier: "ENG-18" },
  });
  expect(await commentsOn(machine, "ENG-18")).toBe(1);
  expect(await statuses()).toEqual(["done"]);
  // The same in Activity, where it starts a line, and where a connector says who may use it.
  for (const [path, said] of [
    ["/activity", `Says it's the CLI on boris, as ${ME}`],
    ["/connectors/linear", SAYS],
  ] as const) {
    const words = wordsOf(await see(path));
    expect([path, words.includes(said)]).toEqual([path, true]);
    // Never bare.
    const times = (text: string) => words.toLowerCase().split(text).length - 1;
    expect([path, times("the cli on boris")]).toEqual([
      path,
      times("says it's the cli on boris"),
    ]);
  }
}, 60_000);

test("Ctrl-C while it waits loses nothing: the request stays, and the answer is there later", async () => {
  const machine = await agentIn();
  const child = machine.start(COMMENT("ENG-15"));
  const waiting = await untilSaid(
    child,
    /^The owner has to approve this first\. It's waiting in Approvals, and didn't run yet\.\nCtrl-C stops the waiting here and loses nothing\. To get the answer later: agent-tools answer ([0-9a-f-]{36})\nDon't send this call again\.\n/,
  );
  const request = waiting[1] ?? "";
  child.kill("SIGINT");
  expect(await child.exited).not.toBe(0);
  expect(await new Response(child.stdout).text()).toBe("");
  expect(await statuses()).toEqual(["waiting"]);

  // Asking for the answer says that it still waits, as often as it's asked.
  for (let asked = 0; asked < 2; asked++) {
    expect(await machine.run("answer", request)).toEqual({
      exitCode: 1,
      stdout: "",
      stderr: `approval_required: The owner hasn't decided yet. It didn't run. Check again later, and don't send the call again. To get the answer: agent-tools answer ${request}\n`,
    });
  }
  // Sending the same call again is the same request, not a second one.
  const again = machine.start(COMMENT("ENG-15"));
  const [, same] = await untilSaid(again, WAITS);
  expect(same).toBe(request);
  again.kill("SIGINT");
  await again.exited;
  expect(await statuses()).toEqual(["waiting"]);

  await press("Approve", request);
  const answer = await machine.run("answer", request);
  expect(answer.exitCode).toBe(0);
  expect(JSON.parse(answer.stdout)).toMatchObject({
    issue: { identifier: "ENG-15" },
  });
  expect(await commentsOn(machine, "ENG-15")).toBe(1);

  // A no ends the waiting with what the owner said, and nothing ran.
  const refused = machine.start(COMMENT("ENG-12"));
  const [, second = ""] = await untilSaid(refused, WAITS);
  await press("Deny", second);
  expect(await refused.exited).toBe(1);
  expect(await new Response(refused.stdout).text()).toBe("");
  expect(await machine.run("answer", second)).toEqual({
    exitCode: 1,
    stdout: "",
    stderr:
      "not_allowed: The owner said no. It didn't run. Don't ask for the same again, unless they tell you to.\n",
  });
  expect(await commentsOn(machine, "ENG-12")).toBe(0);

  // Only its own requests. The owner's machine has none, and neither has another agent.
  const other = await agentIn("codex");
  const mine = await user("mike");
  await mine.login();
  for (const asks of [other, mine]) {
    expect(await asks.run("answer", request)).toEqual({
      exitCode: 1,
      stdout: "",
      stderr: "not_found: You have no request with this ID.\n",
    });
  }
  expect(await machine.run("answer")).toMatchObject({
    exitCode: 1,
    stderr:
      "invalid_input: Usage: agent-tools answer <request> [--out <file>] [--stdout]\n",
  });
}, 90_000);

test("what the CLI finds on the machine is shown to the owner as what it found, with stand-ins for sudo and for another user", async () => {
  // The owner is a user on Boris, and their sign-in can be read by the others there.
  const mike = await user("mike");
  await mike.login();
  await chmod(mike.loginFile, 0o644);
  // The agent's user is next to it, and `sudo` asks it for no password.
  const claude = await user("claude", {
    on: mike.machineFolder,
    sudo: standIns.asksNothing,
  });
  let words = "";
  const added = await add(claude, "claude", async (code) => {
    words = wordsOf((await pageFor(code)).page);
    await allow(code);
  });
  expect(added.exitCode).toBe(0);
  expect(added.stdout).toContain(
    `  note  claude can become root here: sudo asks it for no password.
        Root can read every sign-in on this machine. The owner sees this.
`,
  );
  // It asked sudo for nothing but that.
  expect(await readFile(join(standIns.asksNothing, "asked"), "utf8")).toBe(
    "-n true\n",
  );
  for (const shown of [
    "Its CLI found a way, less than a minute ago: sudo asked it for no password",
    "It can become root there",
    "the machine counts as open",
    "It can read a sign-in of yours there",
    `The one called ${hostname()} .`,
  ]) {
    expect(words).toContain(shown);
  }
  // Its own file has no sign-in of the owner's, so nothing is said about one being replaced.
  expect(added.stdout).not.toContain("The owner's own sign-in is saved here");
  expect(JSON.parse(await savedBy(mike)).token).toStartWith("atm_");
  const { rows } = await database.query(
    "select root_by, cardinality(read_machine_ids) as reads from agent_sign_ins",
  );
  expect(rows).toEqual([{ root_by: "sudo", reads: 1 }]);
}, 60_000);

/** Places that are all in a folder of the test. Never this machine's own. */
async function standInPlaces(more: Partial<Places> = {}): Promise<Places> {
  const folder = await mkdtemp(join(stack.folder, "places-"));
  await mkdir(join(folder, "home/claude"), { recursive: true });
  return {
    containerMarks: [join(folder, "no-such-mark")],
    dockerSockets: [join(folder, "no-such-socket")],
    home: join(folder, "home/claude"),
    homes: join(folder, "home"),
    sudo: join(standIns.asks, "sudo"),
    uid: 1000,
    ...more,
  };
}

async function saveSignIn(home: string, login: unknown, mode = 0o600) {
  const file = join(home, ".config/agent-tools/login.json");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(login));
  await chmod(file, mode);
  return file;
}

test("looking at a machine finds a way to root, a container and a readable sign-in, and nothing where there's none", async () => {
  const plain = await standInPlaces();
  const found = await look(plain);
  expect(found).toMatchObject({
    runsAs: ME,
    rootBy: null,
    readsTokenHashes: [],
  });

  // Root, and root in a container, which isn't root over the machine.
  expect((await look({ ...plain, uid: 0 })).rootBy).toBe(
    found.inContainer ? null : "root",
  );
  const mark = join(plain.homes, "..", "mark");
  await writeFile(mark, "");
  const contained = { ...plain, containerMarks: [mark] };
  expect(await look({ ...contained, uid: 0 })).toMatchObject({
    inContainer: true,
    rootBy: null,
  });
  // sudo without a password, but not for root, who needs none.
  const asksNothing = join(standIns.asksNothing, "sudo");
  expect((await look({ ...plain, sudo: asksNothing })).rootBy).toBe("sudo");
  expect((await look({ ...plain, sudo: undefined })).rootBy).toBeNull();
  expect(
    (await look({ ...plain, sudo: join(plain.homes, "no-sudo") })).rootBy,
  ).toBeNull();

  // Docker's socket, also in a container. A file with its name isn't one.
  const socket = join(plain.homes, "..", "docker.sock");
  const docker = createServer().listen(socket);
  await new Promise((resolve) => docker.once("listening", resolve));
  try {
    const withDocker = { ...contained, dockerSockets: [socket], uid: 0 };
    expect((await look(withDocker)).rootBy).toBe("docker");
    await chmod(socket, 0o000);
    expect((await look({ ...withDocker, uid: 1000 })).rootBy).toBe(
      userInfo().uid === 0 ? "docker" : null,
    );
  } finally {
    docker.close();
  }
  expect((await look({ ...plain, dockerSockets: [mark] })).rootBy).toBeNull();

  // A sign-in in its own file that isn't an agent's could be the owner's.
  const reads = async (places = plain) => (await look(places)).readsTokenHashes;
  const owners = { app: stack.app, token: "atm_the-owners" };
  const own = await saveSignIn(plain.home, owners);
  expect(await reads()).toEqual([hashOf(owners.token)]);
  // Its own, as an agent, isn't.
  await saveSignIn(plain.home, { ...owners, token: "ata_its-own" });
  expect(await reads()).toEqual([]);
  // Another user's, when this one can read it. One that it can't read isn't found.
  const others = join(plain.homes, "mike");
  const theirs = await saveSignIn(others, owners, 0o644);
  expect(await reads()).toEqual([hashOf(owners.token)]);
  if (userInfo().uid !== 0) {
    await chmod(theirs, 0o000);
    expect(await reads()).toEqual([]);
    await chmod(theirs, 0o644);
  }
  await writeFile(own, "not a sign-in");
  expect(await reads()).toEqual([hashOf(owners.token)]);

  // Every one that it finds is named, each once. Its own may be an old one, or another app's, and the owner's comes after.
  const old = { app: "https://another.example", token: "atm_an-old-one" };
  await saveSignIn(plain.home, old);
  await saveSignIn(join(plain.homes, "ada"), owners, 0o644);
  expect((await reads()).sort()).toEqual(
    [hashOf(old.token), hashOf(owners.token)].sort(),
  );
});

test("looking at a machine ends, whatever other users put in their homes", async () => {
  const plain = await standInPlaces();
  const owners = { app: stack.app, token: "atm_the-owners" };
  const fileIn = async (user: string) => {
    const file = join(plain.homes, user, ".config/agent-tools/login.json");
    await mkdir(dirname(file), { recursive: true });
    return file;
  };
  // A named pipe that nobody writes to. Opening it used to wait for good.
  const pipe = await fileIn("pipe");
  expect(Bun.spawnSync(["mkfifo", pipe]).exitCode).toBe(0);
  // A file that's far too long for a sign-in, with one at its start. It isn't read whole.
  const long = await fileIn("long");
  const tooLong = { app: stack.app, token: "atm_in-a-long-file" };
  await writeFile(long, `${JSON.stringify(tooLong)}${" ".repeat(5_000_000)}`);
  // A link to what never ends, and a folder.
  await symlink("/dev/zero", await fileIn("endless"));
  await mkdir(await fileIn("folder"));
  // One just under the limit is still read.
  const most = JSON.stringify({ app: stack.app, token: "atm_a-long-one" });
  await writeFile(await fileIn("most"), most.padEnd(4096));
  const more = JSON.stringify({ app: stack.app, token: "atm_one-too-long" });
  await writeFile(await fileIn("more"), more.padEnd(4097));
  await saveSignIn(join(plain.homes, "mike"), owners, 0o644);

  const start = Date.now();
  const found = await look(plain);
  expect(Date.now() - start).toBeLessThan(5_000);
  expect(found.readsTokenHashes.sort()).toEqual(
    [hashOf(owners.token), hashOf("atm_a-long-one")].sort(),
  );

  // A sudo that sits through TERM is killed, and counts as no way.
  const stubborn = join(plain.homes, "..", "sudo");
  await writeFile(
    stubborn,
    "#!/bin/sh\ntrap '' TERM\nwhile :; do sleep 1; done\n",
  );
  await chmod(stubborn, 0o755);
  let told = 0;
  const slow = await look({ ...plain, sudo: stubborn }, () => told++);
  expect(slow.rootBy).toBeNull();
  // Whoever calls hears of sudo before it's asked, and only when it is.
  expect(told).toBe(1);
  await look({ ...plain, sudo: undefined }, () => told++);
  await look({ ...plain, uid: 0 }, () => told++);
  expect(told).toBe(1);

  // And when something else doesn't answer, it gives up, and says nothing of what it found.
  const never = look({ ...plain, sudo: stubborn }, undefined, 300);
  await expect(never).rejects.toThrow(
    "took more than 0.3 seconds, so it stopped",
  );

  // A thousand homes are all looked at. More than twenty sign-ins aren't sent.
  for (let at = 0; at < 30; at++) {
    await saveSignIn(
      join(plain.homes, `user-${at}`),
      { ...owners, token: `atm_number-${at}` },
      0o644,
    );
  }
  expect((await look(plain)).readsTokenHashes).toHaveLength(20);
}, 60_000);

test("the page with the code says which of the two it gives, and an agent's code never connects a machine", async () => {
  // A machine's code: everything, as the owner.
  const machine = await user("mike");
  let device = "";
  const login = await machine.login(async (code) => {
    const path = await clients.enterCode(code);
    expect(path).toStartWith("/device");
    device = wordsOf(await see(path));
    await clients.connectMachine(code);
  });
  expect(login.exitCode).toBe(0);
  expect(device).toContain("This gives everything, as you");
  expect(device).toContain(
    "An agent gets in with agent-tools agent add, and what you pick",
  );

  // An agent's code leads to its own page, also from the link. /device has no button for it.
  const agent = await user("claude");
  const added = await add(agent, "claude", async (code) => {
    const fromLink = await owner().open(`/device?user_code=${code}`);
    const shown = await fromLink.text();
    // Only shown, until the owner says that it matches.
    expect(wordsOf(visible(shown)).replaceAll(" ", "")).toContain(
      code.replace("-", ""),
    );
    const { path } = await pageFor(code);
    const direct = await owner().open(
      `/device?request=${path.split("/").at(-1)}`,
    );
    const where = direct.headers.get("location") ?? (await direct.text());
    expect(where).not.toContain(">Connect<");
    await allow(code);
  });
  expect(added.exitCode).toBe(0);
  expect(await count("machines")).toBe(1);
  expect(await count("agents")).toBe(1);
}, 60_000);

test("an Allow from a page that no longer shows what's there does nothing, and the owner sees why", async () => {
  const first = await user();
  const second = await user();
  // Both ask with one name, and the owner has both pages open.
  let stale = { path: "", page: "" };
  let outcome = "";
  const one = add(first, "claude-code", async (code) => {
    const two = await add(second, "claude-code", async (other) => {
      const { path } = await pageFor(other);
      stale = { path, page: await (await owner().open(path)).text() };
      // The first one gets in while the second page is open.
      await allow(code);
      while (!(await savedBy(first))) await Bun.sleep(50);
      const form = findForm(stale.page, ">Allow<");
      const body = new FormData();
      for (const [name, value] of form.untouched) body.append(name, value);
      const response = await owner().open(path, { method: "POST", body });
      const where = response.headers.get("location") ?? "";
      expect(where).toEndWith("?problem=changed");
      outcome = wordsOf(await see(where));
      // They look again, and decide with what the page shows now.
      await allow(other);
    });
    expect(two.exitCode).toBe(0);
  });
  expect((await one).exitCode).toBe(0);
  expect(outcome).toContain(
    "Nothing was allowed, because this changed while the page was open. Look again at what's below, and then decide.",
  );
  expect(outcome).toContain(
    "There is one with this name on this machine already",
  );
  // The second one replaced the first, because the owner saw it and said so.
  expect((await first.run("who")).exitCode).toBe(1);
  expect((await second.run("who")).exitCode).toBe(0);
  expect(await count("agent_sign_ins")).toBe(1);
}, 60_000);

// The machine's page.

/** Lets in an agent that says it's on a machine with this name. */
async function addOn(
  machine: Machine,
  name: string,
  machineName: string,
  fields: Record<string, string> = {},
) {
  const flags = ["--machine", machineName, "--app", stack.app];
  const added = await add(machine, name, (code) => allow(code, fields), flags);
  if (added.exitCode !== 0) throw new Error(added.stderr + added.stdout);
  const { rows } = await database.query(
    "select agent_id from agent_sign_ins where name = $1 and machine_name = $2",
    [name, machineName],
  );
  return String(rows[0].agent_id);
}

const isOut = async (machine: Machine) => {
  const { exitCode, stderr } = await machine.run("who");
  return exitCode === 1 && stderr.startsWith("signed_out: ");
};

test("in Activity the owner's own calls say so, so a name that stands alone is always an agent's", async () => {
  const mike = await user("mike");
  expect((await mike.login()).exitCode).toBe(0);
  expect((await mike.run("linear", "list-my-issues")).exitCode).toBe(0);
  // An agent that calls itself what the owner's machine is called, where that can be a name.
  const name = /^[a-z0-9][a-z0-9-]{0,39}$/.test(hostname())
    ? hostname()
    : "boris";
  const twin = await user("claude");
  await addOn(twin, name, hostname(), { "reads:linear": "allow" });
  expect((await twin.run("linear", "list-my-issues")).exitCode).toBe(0);

  const page = await see("/activity");
  // Each row's words, from where its first line starts.
  const rows = page
    .split('<span class="main">')
    .slice(1)
    .map((row) => wordsOf(row).trim());
  expect(rows).toHaveLength(2);
  // The newest is first: the agent's, which starts with its name alone.
  const [agents = "", owners = ""] = rows;
  expect(owners).toStartWith(`You, on ${hostname()} `);
  expect(agents).toStartWith(`${name} `);
  expect(agents).toContain(`Says it's the CLI on ${hostname()}, as ${ME}`);
  expect(agents).not.toContain("You, on");
}, 60_000);

test("a machine has a page whatever it's called, and an agent there ends with its own button", async () => {
  for (const name of ["..", "a/b", "100% ü", "m".repeat(100)]) {
    const machine = await user();
    await addOn(machine, "claude-code", name);
    const path = machinePage(name);
    // The list leads there, with the name as a query.
    expect([name, (await see("/machines")).includes(`href="${path}"`)]).toEqual(
      [name, true],
    );
    const page = await owner().open(path);
    expect([name, page.status]).toEqual([name, 200]);
    const words = wordsOf(visible(await page.text()));
    expect(words).toContain(`Says it's the CLI on ${name}, as ${ME}`);
    expect(words).toContain("Its CLI looked just now.");
    expect(await isOut(machine)).toBe(false);

    // The button leads back to the page, which nobody names any more. It says so, and is no error.
    const after = await owner().submit(path, ">Disconnect<");
    expect([name, await isOut(machine)]).toEqual([name, true]);
    expect([name, after.response.status]).toEqual([name, 200]);
    const left = await owner().open(path);
    expect([name, left.status]).toEqual([name, 200]);
    expect(wordsOf(visible(await left.text()))).toContain(
      "Nobody is signed in there",
    );
  }
  // The same for a name that nobody ever had. Only a page without a name is no page.
  const never = await owner().open(machinePage("nobody-has-this"));
  expect(never.status).toBe(200);
  expect(wordsOf(visible(await never.text()))).toContain(
    "No sign-in that names the machine nobody-has-this works any more.",
  );
  for (const path of ["/machines/one", "/machines/one?name="]) {
    expect([path, (await owner().open(path)).status]).toEqual([path, 404]);
  }
  expect(await count("agent_sign_ins")).toBe(0);
}, 120_000);

test("a machine is open whatever its agents' CLIs say, the page says what they found, and revoking your own sign-in leaves the agents in", async () => {
  const here = machinePage();
  const badge = async () =>
    (await see(here)).match(/>(Open|Separate)</)?.[1] ?? "none";
  /** The word next to the machine in the list. */
  const listed = async () =>
    (await see("/machines")).match(
      /class="trail">.*?ls-badge \w+">(\w+)</s,
    )?.[1] ?? "none";
  const mike = await user("mike");
  expect((await mike.login()).exitCode).toBe(0);
  let words = wordsOf(await see(here));
  expect(await listed()).toBe("Open");
  for (const said of [
    "Never checked",
    `Everything on ${hostname()} counts as you.`,
    "Everything, without asking.",
  ]) {
    expect(words).toContain(said);
  }
  expect(await badge()).toBe("Open");
  // One sign-in has its own button, and needs no second one.
  expect(words).not.toContain("Sign out everything");

  // An agent on a machine of its own that says it's this one. It found nothing.
  const claude = await user("claude");
  await addOn(claude, "claude-code", hostname());
  words = wordsOf(await see(here));
  // What an agent says never makes a machine separate. The page only says that nothing speaks against it.
  expect(await badge()).toBe("Open");
  const NOTHING_AGAINST =
    "So nothing that was found speaks against Separate. It still counts as Open.";
  const NOT_APART = "The agents here aren't kept apart.";
  expect(words).not.toContain(NOT_APART);
  for (const said of [
    "Each agent here says it has a user or a container of its own.",
    NOTHING_AGAINST,
    "only you can call a machine Separate, and you can't yet.",
    "Each agent's own CLI looked when it asked to get in, and nobody else checked.",
    "If you revoke your own, the 1 agent here stays in, with what you picked.",
    "An agent says itself which machine it's on.",
  ]) {
    expect(words).toContain(said);
  }
  // The list says the same word.
  expect(await listed()).toBe("Open");

  // One next to the owner's user finds their sign-in. That speaks against it.
  const codex = await user("codex", { on: mike.machineFolder });
  const codexId = await addOn(codex, "codex", hostname());
  words = wordsOf(await see(here));
  expect(await badge()).toBe("Open");
  expect(words).toContain(NOT_APART);
  expect(words).not.toContain(NOTHING_AGAINST);
  expect(words).toContain("The CLI of codex could read a sign-in of yours,");
  expect(words).toContain("the 2 agents here stay in");
  expect(await listed()).toBe("Open");

  // Their own button ends their own sign-in, and nothing else.
  await owner().submit(here, ">Revoke<");
  expect((await mike.run("linear", "list-my-issues")).stderr).toBe(
    "signed_out: This machine is signed out. Run: agent-tools login\n",
  );
  expect([await isOut(claude), await isOut(codex)]).toEqual([false, false]);
  words = wordsOf(await see(here));
  expect(words).not.toContain("Everything, without asking.");
  expect(words).not.toContain("could read a sign-in of yours");
  // Both agents run as this test's user. What that means depends on where the test runs.
  const { inContainer } = await look(await standInPlaces());
  expect(words).toContain(
    inContainer
      ? "Nobody can tell from here whether that's one container."
      : `both say they run as the user ${ME} .`,
  );
  expect(words).toContain(inContainer ? NOTHING_AGAINST : NOT_APART);
  expect(await badge()).toBe("Open");

  await owner().submit(here, [`value="${codexId}"`, ">Disconnect<"]);
  expect([await isOut(claude), await isOut(codex)]).toEqual([false, true]);
  expect(wordsOf(await see(here))).toContain(NOTHING_AGAINST);
  expect(await badge()).toBe("Open");
  expect(await listed()).toBe("Open");
}, 120_000);

test("'Sign out everything' ends what the page listed and nothing else, and says what came in since", async () => {
  const here = machinePage();
  const everything = ">Sign out everything on ";
  const mike = await user("mike");
  expect((await mike.login()).exitCode).toBe(0);
  const service = await user("agent-tools", { on: mike.machineFolder });
  expect((await service.login()).exitCode).toBe(0);
  await database.query(
    "update machines set is_home_connection = true where token_hash = $1",
    [hashOf(await service.token())],
  );
  // An agent that says it's here, with a request that waits for the owner.
  const claude = await user("claude");
  const asks = { "reads:linear": "allow", "writes:linear": "ask" };
  await addOn(claude, "claude-code", hostname(), asks);
  const waiting = claude.start(COMMENT("ENG-18"));
  await untilSaid(waiting, WAITS);
  waiting.kill("SIGINT");
  await waiting.exited;
  expect(await statuses()).toEqual(["waiting"]);
  // The same agent's name on a machine with another name.
  const elsewhere = await user("claude");
  await addOn(elsewhere, "claude-code", `${hostname()}-2`);

  // The page lists what the button ends, in words.
  const page = await see(here);
  const words = wordsOf(page);
  for (const said of [
    "This ends all of these at once, each from its next call:",
    "Your sign-in from ",
    "claude-code . It's disconnected, and what it asked for is cancelled.",
    "Home Connection stops, and the connectors that run at home stop working until you set it up again.",
    "Nothing else ends, also not on a machine with the same name.",
  ]) {
    expect(words).toContain(said);
  }
  const body = new FormData();
  for (const [name, value] of findForm(page, everything).hidden) {
    body.append(name, value);
  }
  expect(body.getAll("machine")).toHaveLength(2);
  expect(body.getAll("agent")).toHaveLength(1);

  // Two sign in after the owner opened the page: one of their own, and an agent.
  const late = await user("mike");
  expect((await late.login()).exitCode).toBe(0);
  const codex = await user("codex");
  await addOn(codex, "codex", hostname());

  const answer = await owner().open(here, { method: "POST", body });
  const after = answer.headers.get("location") ?? "";
  expect(after).toBe(`${here}&after=everything`);
  expect([
    await isOut(mike),
    await isOut(service),
    await isOut(claude),
  ]).toEqual([true, true, true]);
  // What the agent asked for ended with it.
  expect(await statuses()).toEqual(["cancelled"]);
  // What the page didn't show stays, and so does a machine with another name.
  expect([
    await isOut(late),
    await isOut(codex),
    await isOut(elsewhere),
  ]).toEqual([false, false, false]);
  const left = wordsOf(await see(after));
  for (const said of [
    "Not everything here is signed out",
    "What's below signed in after you opened it, and is still in.",
    "Everything, without asking.",
    `Says it's the CLI on ${hostname()}, as ${ME}`,
  ]) {
    expect(left).toContain(said);
  }
  expect(left).not.toContain("Only for Home Connection.");

  // Now with those two on the list.
  const { response } = await owner().submit(here, everything);
  expect(response.headers.get("location")).toBe(after);
  expect([await isOut(late), await isOut(codex)]).toEqual([true, true]);
  expect(await isOut(elsewhere)).toBe(false);
  const over = await owner().open(after);
  expect(over.status).toBe(200);
  expect(wordsOf(visible(await over.text()))).toContain(
    "Nobody is signed in there",
  );
  // Nothing was deleted that the owner may want to look up: the sign-ins are revoked, the agents disconnected.
  expect(await count("machines where revoked_at is not null")).toBe(3);
  expect(await count("agents where disconnected_at is not null")).toBe(2);
  expect(await count("agent_sign_ins")).toBe(1);
}, 120_000);
