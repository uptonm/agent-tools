import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { hostname, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { Pool } from "pg";
import { look, type Places } from "../apps/cli/look";
import { approvalDelegate } from "./agent-client";
import {
  codeIn,
  createClients,
  findForm,
  machinePage,
  visible,
} from "./clients";
import { OWNER } from "./fake-clerk";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { FAKE_SPOTIFY_APP } from "./fake-spotify";
import { type LocalStack, startLocalStack } from "./local-stack";

// An agent on a machine, from its side: the compiled CLI in a home folder of
// its own, the production build of the site, and the owner in a browser. For
// sudo and other users there are stand-ins. Nothing here looks at this
// machine's own sign-in, or at anything else outside the test's folder.

const mayUseDocker = await access(
  "/var/run/docker.sock",
  constants.R_OK | constants.W_OK,
).then(
  () => true,
  () => false,
);

/**
 * For what the CLI says where it finds no way to become root, or only sudo.
 * Docker is one, and nothing hides it from the compiled CLI. So on somebody's
 * own machine with Docker these are left out. GitHub's workflow closes Docker
 * first, and there they always run.
 */
const testWithoutDocker = test.skipIf(mayUseDocker && !process.env.CI);

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
/** Only a `sudo` that asks for a password, or one that doesn't. The CLI needs nothing else from the path. */
let standIns: { asks: string; asksNothing: string };

const APPS = { linear: LINEAR_APP };

beforeAll(async () => {
  stack = await startLocalStack(APPS);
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
    agent,
  }: {
    on?: string;
    sudo?: string;
    env?: Record<string, string>;
    /** The agent that every command from there names, as the setting in its app does. */
    agent?: string;
  } = {},
) {
  const machineFolder = on ?? (await mkdtemp(join(stack.folder, "boris-")));
  const home = join(machineFolder, name);
  await mkdir(home, { recursive: true });
  const machine = await clients.createMachine({
    home,
    env: { PATH: sudo, ...env },
    ...(agent && { agent }),
  });
  return Object.assign(machine, { machineFolder });
}

/**
 * What's saved for whoever a call from there is: the agent that it names, in
 * that agent's own file, or the machine's own. As text, and empty when there's
 * nothing.
 */
const savedBy = (machine: Machine) =>
  readFile(machine.signInFile, "utf8").catch(() => "");

/** A text as a pattern that matches only itself. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What a call hears that names an agent which has no sign-in that works here. */
const NO_SIGN_IN = (name: string) =>
  `signed_out: ${name} has no sign-in that works on this machine. Run: agent-tools agent add ${name}. Its owner then has to allow it.\n`;

/** What a call hears that names nobody, where only agents have a sign-in. */
const NAMES_NOBODY = (...names: string[]) =>
  `signed_out: This call names no agent, and this machine has no sign-in of its own that works.
With a sign-in of their own here: ${names.join(", ")}.
To call as one, name it first: agent-tools --as ${names[0]} <command>
The machine's own is its owner's to add: agent-tools login
`;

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

/**
 * An agent that's in, on a machine of its own, with Linear's reads on Allow
 * and its writes on Ask. Every command from there names it.
 */
async function agentIn(name = "claude-code") {
  const machine = await user("claude", { agent: name });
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

testWithoutDocker(
  "an agent on a machine of its own asks, the owner picks what it may do, and it's in with a sign-in of its own",
  async () => {
    // As it is before its app names it: the command itself says whom it's for.
    const machine = await user();
    const named = await user("claude", {
      on: machine.machineFolder,
      agent: "claude-code",
    });
    const settings = join(machine.home, ".claude/settings.json");
    let [page, outcome, savedWhileItWaits] = ["", "", [""]];
    let rowsBeforeAllow = -1;
    let whoWhileItWaits = { exitCode: 0, stdout: "", stderr: "" };
    const added = await add(machine, "claude-code", async (code) => {
      ({ page } = await pageFor(code));
      rowsBeforeAllow =
        (await count("agents")) + (await count("agent_sign_ins"));
      savedWhileItWaits = await readdir(dirname(named.signInFile));
      whoWhileItWaits = await named.run("who");
      outcome = await allow(code, {
        "reads:linear": "allow",
        "writes:linear": "ask",
      });
    });

    expect(added.stderr).toBe("");
    expect(added.exitCode).toBe(0);
    const { code } = added;
    const line = literal('"env": { "AGENT_TOOLS_AGENT": "claude-code" }');
    expect(added.stdout).toMatch(
      new RegExp(
        `^Looking at this machine\\. Nothing is changed yet\\.
  note  It asks sudo whether it would run a command without a password
        \\("sudo -n true"\\)\\. Some machines write that down as an attempt\\.
  Agent    claude-code
  Machine  boris
  User     ${ME}(, in a container)?
  File     ${literal(named.signInFile)}
  note  Claude Code's settings stay as they are: Claude Code has no settings here\\.
        Once claude-code is in, this prints how to name it by hand\\.

Its owner opens this link and chooses what it may do:
  ${literal(stack.app)}/device\\?user_code=${code}
Check that the page shows this code: ${code}
Waiting for the owner to allow it\\.\\.\\.
claude-code on boris is in\\.
Claude Code's settings were left alone: Claude Code has no settings here\\.
To make every command that Claude Code runs name it, add this to ${literal(settings)}:
  ${line}
A call that names nobody has no sign-in here\\.
Set AGENT_TOOLS_AGENT=claude-code once where claude-code runs, and every call from there is claude-code's\\.
To see whether it works, run this from inside the agent: agent-tools who
$`,
      ),
    );
    // Claude Code isn't set up in this home, so nothing was made for it.
    expect(await readdir(machine.home)).not.toContain(".claude");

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
    // Nothing was saved about it before the owner's Allow, there or here. What
    // waits here is a draft, which no call takes for a sign-in.
    expect(rowsBeforeAllow).toBe(0);
    expect(savedWhileItWaits).toEqual([
      expect.stringMatching(/^claude-code\.json\.[0-9a-f-]{36}$/),
    ]);
    expect(whoWhileItWaits).toEqual({
      exitCode: 1,
      stdout: "",
      stderr: NO_SIGN_IN("claude-code"),
    });
    expect(outcome).toContain("It's in");

    // Its sign-in is in a file of its own, which only this user reads. The machine has none of its own.
    const saved = JSON.parse(await savedBy(named));
    expect(saved).toEqual({
      app: stack.app,
      token: expect.stringMatching(/^ata_[\w-]{43}$/),
      agent: "claude-code",
    });
    expect(await readdir(dirname(machine.loginFile))).toEqual(["agents"]);
    expect(await readdir(dirname(named.signInFile))).toEqual([
      "claude-code.json",
    ]);
    expect((await stat(named.signInFile)).mode & 0o777).toBe(0o600);
    const everything = JSON.stringify(
      await Promise.all(
        ["machine_requests", "agent_sign_ins", "agents", "machines"].map(
          async (table) =>
            (await database.query(`select * from ${table}`)).rows,
        ),
      ),
    );
    expect(everything).toContain(hashOf(saved.token));
    for (const place of [everything, stack.log(), page, added.stdout]) {
      expect(place).not.toContain(saved.token);
    }
    expect(await count("machines")).toBe(0);

    // From here on, a call that names it is that agent, with what the owner
    // picked: by the setting of its app, or by the flag.
    const who = {
      exitCode: 0,
      stderr: "",
      stdout: `This call is from claude-code on boris, as ${ME}.\n`,
    };
    expect(await named.run("who")).toEqual(who);
    expect(await machine.run("--as", "claude-code", "who")).toEqual(who);
    // A call that names nobody gets nothing of the agent's. It hears how to name
    // itself, before it hears of `login`.
    expect(await machine.run("who")).toEqual({
      exitCode: 0,
      stderr: "",
      stdout: `This call names no agent, and this machine has no sign-in of its own.
  As claude-code   agent-tools --as claude-code who
  For an agent     agent-tools agent add <name>
  For yourself     agent-tools login
`,
    });
    expect(await machine.run("linear", "list-my-issues")).toEqual({
      exitCode: 1,
      stdout: "",
      stderr: NAMES_NOBODY("claude-code"),
    });
    const read = await named.run("linear", "list-my-issues", "--limit", "1");
    expect(read.exitCode).toBe(0);
    const { rows } = await database.query(
      "select via, machine_id, agent_id is not null as is_agent from activity",
    );
    expect(rows).toEqual([{ via: "cli", machine_id: null, is_agent: true }]);
    // Linear only: nothing else is in its list.
    const help = await named.run("--help");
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
  },
  60_000,
);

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
  // Not even the draft is left.
  expect(await readdir(dirname(machine.loginFile))).toEqual(["agents"]);
  expect(await readdir(dirname(machine.agentFile("claude-code")))).toEqual([]);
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

test("where the machine's own sign-in is saved, the agent's gets a file next to it, and nothing ever takes the machine's place", async () => {
  const machine = await user("mike");
  const login = await machine.login();
  expect(login.exitCode).toBe(0);
  const owners = await savedBy(machine);
  const ownersToken: string = JSON.parse(owners).token;
  expect(ownersToken).toStartWith("atm_");
  // The same user, as the agent's app runs commands: with its name.
  const claude = await user("mike", {
    on: machine.machineFolder,
    agent: "claude",
  });
  const asOwner = `This call is from the owner, on ${hostname()}.\n`;

  const told = `  File     ${claude.signInFile}
  note  This machine's own sign-in is saved in ${machine.loginFile}.
        It stays as it is. claude's is saved next to it, in a file of its own.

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
  expect(await savedBy(claude)).toBe("");
  expect((await machine.run("who")).stdout).toBe(asOwner);
  // A call with the agent's name has nothing to use, and doesn't use the owner's.
  expect((await claude.run("who")).stderr).toBe(NO_SIGN_IN("claude"));
  // The owner sees that it can read their sign-in there, and which one.
  const words = wordsOf(page);
  expect(words).toContain("It can read a sign-in of yours there");
  expect(words).toContain(`The one called ${hostname()} .`);

  // The owner allows it: the agent's is saved next to the machine's own, which is as it was.
  const added = await add(machine, "claude");
  expect(added.stderr).toBe("");
  expect(added.stdout).toContain(told);
  expect(added.stdout).toEndWith(
    `claude on boris is in.
To call as claude, put --as before the command, or set AGENT_TOOLS_AGENT where it runs:
  agent-tools --as claude <command>
  AGENT_TOOLS_AGENT=claude
A call that names nobody uses the sign-in in ${machine.loginFile}, not claude's.
To see whether it works, run this from inside the agent: agent-tools who
`,
  );
  expect(await savedBy(machine)).toBe(owners);
  const saved = JSON.parse(await savedBy(claude));
  expect(saved).toMatchObject({ agent: "claude" });
  expect(saved.token).toStartWith("ata_");
  // Each call is whose its sign-in is: the agent's with its name, the owner's without.
  const asClaude = `This call is from claude on boris, as ${ME}.\n`;
  expect((await claude.run("who")).stdout).toBe(asClaude);
  expect((await machine.run("--as", "claude", "who")).stdout).toBe(asClaude);
  expect((await machine.run("who")).stdout).toBe(asOwner);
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
    expect((await claude.run("who")).exitCode).toBe(0);
    await allow(code);
  });
  expect(next.stdout).toContain(
    `  note  claude has a sign-in here already. It works until the owner allows
        this one. Then it ends, and they pick again what the agent may do.
  note  This machine's own sign-in is saved in ${machine.loginFile}.`,
  );
  expect(again).toContain(
    "There is one with this name on this machine already",
  );
  expect(again).toContain("that one is disconnected");
  expect(await whoIs(saved.token)).toBe(401);
  expect((await claude.run("who")).stdout).toBe(asClaude);
  expect(await count("agents")).toBe(2);
  expect(await count("agent_sign_ins")).toBe(1);

  // The owner signs in anew while an agent waits for its Allow. However late
  // that comes, the agent's never takes the place of the owner's new one.
  let newest = "";
  const late = await add(machine, "claude", async (code) => {
    expect((await machine.login()).exitCode).toBe(0);
    newest = await savedBy(machine);
    await allow(code);
  });
  expect(late.exitCode).toBe(0);
  expect(JSON.parse(newest).token).toStartWith("atm_");
  expect(newest).not.toBe(owners);
  expect(await savedBy(machine)).toBe(newest);
  expect((await machine.run("who")).stdout).toBe(asOwner);
  expect((await claude.run("who")).stdout).toBe(asClaude);
  expect(await readdir(dirname(machine.loginFile))).toEqual([
    "agents",
    "login.json",
  ]);
  expect(await readdir(dirname(claude.signInFile))).toEqual(["claude.json"]);
}, 90_000);

const AS_CLAUDE = NO_SIGN_IN("claude");
const NOT_A_NAME = (from: string) =>
  `invalid_input: ${from} has to name an agent: lower-case letters, digits and dashes, at most 40. Nothing was done.\n`;

test("a call that names an agent never uses the owner's sign-in, whatever is wrong with the agent's", async () => {
  const machine = await user("mike");
  expect((await machine.login()).exitCode).toBe(0);
  const owners = await savedBy(machine);
  const named = await user("mike", {
    on: machine.machineFolder,
    agent: "claude",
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
  // The same in the agent's own file: the owner's token there is nobody's, whatever name is next to it.
  await mkdir(dirname(named.signInFile), { recursive: true });
  await writeFile(
    named.signInFile,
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
  await rm(named.signInFile);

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

  const UNNAMED =
    "invalid_input: No agent may be called unnamed. That is the built-in agent for a call that gives no name. Nothing was done.\n";
  for (const name of ["unnamed", "Unnamed", "UNNAMED", " unnamed "]) {
    expect([name, await machine.run("agent", "add", name)]).toEqual([
      name,
      { exitCode: 1, stdout: "", stderr: UNNAMED },
    ]);
    expect([name, await machine.run("--as", name, "who")]).toEqual([
      name,
      { exitCode: 1, stdout: "", stderr: UNNAMED },
    ]);
  }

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

test("an agent's own sign-in is only for a call that names it, and the flag wins over the setting", async () => {
  const claude = await agentIn("claude");
  const folder = claude.machineFolder;
  const who = `This call is from claude on boris, as ${ME}.\n`;
  const asCodex = NO_SIGN_IN("codex");
  /** The same user, with what its app's setting says, or with none. */
  const withSetting = (name?: string) =>
    user("claude", { on: folder, ...(name && { agent: name }) });
  const nobody = await withSetting();

  // With its name it's that agent: by the setting, or by the flag.
  expect((await claude.run("who")).stdout).toBe(who);
  expect((await nobody.run("--as", "claude", "who")).stdout).toBe(who);
  // Without one there's no sign-in to use, for any command. It hears how to name itself.
  expect(await nobody.run("who")).toEqual({
    exitCode: 0,
    stderr: "",
    stdout: `This call names no agent, and this machine has no sign-in of its own.
  As claude      agent-tools --as claude who
  For an agent   agent-tools agent add <name>
  For yourself   agent-tools login
`,
  });
  for (const command of [
    ["linear", "list-my-issues"],
    ["status"],
    ["serve"],
    ["answer", crypto.randomUUID()],
  ]) {
    expect([command, await nobody.run(...command)]).toEqual([
      command,
      { exitCode: 1, stdout: "", stderr: NAMES_NOBODY("claude") },
    ]);
  }
  // Another agent's name never gets it.
  expect(await nobody.run("--as", "codex", "who")).toEqual({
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
  expect((await claude.run("--as", "codex", "who")).stderr).toBe(asCodex);

  // A sign-in that can't be read is as good as none: the agent hears how it gets one.
  const saved = await savedBy(claude);
  for (const broken of [saved.slice(0, 20), "{}", ""]) {
    await writeFile(claude.signInFile, broken);
    expect((await claude.run("who")).stderr).toBe(AS_CLAUDE);
  }
  await writeFile(claude.signInFile, saved);
  await chmod(claude.signInFile, 0o000);
  if (userInfo().uid !== 0) {
    expect((await claude.run("who")).stderr).toBe(AS_CLAUDE);
  }
  await chmod(claude.signInFile, 0o600);

  // One that says it's another agent than the app knows: the app goes by the token alone.
  await writeFile(
    nobody.agentFile("codex"),
    JSON.stringify({ ...JSON.parse(saved), agent: "codex" }),
  );
  expect((await nobody.run("--as", "codex", "who")).stdout).toBe(who);
  await rm(nobody.agentFile("codex"));

  // A version from before each agent had a file saved the agent's sign-in as
  // the machine's own. There it goes on working, for that agent and no other.
  await rename(claude.signInFile, claude.loginFile);
  expect((await claude.run("who")).stdout).toBe(who);
  expect((await nobody.run("who")).stdout).toBe(who);
  expect((await nobody.run("--as", "codex", "who")).stderr).toBe(asCodex);

  // The owner signs the machine in there. The agent's moves to its own file
  // first, and works as before. The machine's own is another sign-in.
  const login = await nobody.login(clients.connectAsUnnamed);
  expect(login.stderr).toBe("");
  expect(login.stdout).toStartWith(
    `claude's sign-in was saved in ${claude.loginFile}. It's in ${claude.signInFile} now, and works as before with --as claude.\n`,
  );
  expect(await savedBy(claude)).toBe(saved);
  expect((await claude.run("who")).stdout).toBe(who);
  expect(JSON.parse(await savedBy(nobody)).token).toStartWith("atm_");
  expect((await nobody.run("who")).stdout).toStartWith(
    `This call is from Unnamed on ${hostname()}: `,
  );
}, 90_000);

test("a sign-in that's refused stays where it is, and the agent hears how it gets a new one", async () => {
  const machine = await agentIn();
  const saved = await savedBy(machine);
  const signedOut = NO_SIGN_IN("claude-code");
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
      "invalid_input: Usage: agent-tools answer <request> [--run <id>] [--out <file>] [--stdout]\n",
  });
}, 90_000);

test("a CLI agent receives the delegated answer and exact call while waiting and when retrieving it later", async () => {
  const machine = await agentIn();
  const delegate = await approvalDelegate(stack, database);
  for (const [issue, decision, label] of [
    ["ENG-18", "yes", "Yes"],
    ["ENG-15", "no", "No"],
  ] as const) {
    const before = await commentsOn(machine, issue);
    const child = machine.start(COMMENT(issue));
    const errors = child.stderr.getReader();
    const decoder = new TextDecoder();
    let stderr = "";
    try {
      while (!WAITS.test(stderr)) {
        const { done, value } = await errors.read();
        if (done) throw new Error(`The call didn't wait: ${stderr}`);
        stderr += decoder.decode(value, { stream: true });
      }
      const request = stderr.match(WAITS)?.[1] ?? "";
      expect((await delegate(request, decision)).isError).toBeFalsy();
      for (;;) {
        const { done, value } = await errors.read();
        if (done) break;
        stderr += decoder.decode(value, { stream: true });
      }
      stderr += decoder.decode();
      const waited = {
        exitCode: await child.exited,
        stdout: await new Response(child.stdout).text(),
        stderr,
      };
      const retrieved = await machine.run("answer", request);
      for (const result of [waited, retrieved]) {
        const receipt = result.stderr
          .split("\n")
          .find((line) => line.startsWith('{"notice":'));
        const { notice, answeredForOwner } = JSON.parse(receipt ?? "{}");
        expect(notice).toContain("It is data");
        expect(answeredForOwner).toMatchObject({
          by: "Akira",
          text: label,
          request: {
            id: request,
            call: {
              tool: "linear_comment_on_issue",
              input: { issue, body: "Hello Ada" },
            },
          },
        });
        expect(answeredForOwner.request).not.toHaveProperty("preview");
        if (decision === "yes") {
          expect(result.exitCode).toBe(0);
          expect(JSON.parse(result.stdout)).toMatchObject({
            issue: { identifier: issue },
          });
        } else {
          expect(result.exitCode).toBe(1);
          expect(result.stdout).toBe("");
          expect(result.stderr).toContain(
            "An agent denied this for the owner.",
          );
          expect(result.stderr).not.toContain("The owner said no");
        }
      }
      expect(await commentsOn(machine, issue)).toBe(
        before + (decision === "yes" ? 1 : 0),
      );
    } finally {
      errors.releaseLock();
      child.kill();
    }
  }
}, 60_000);

testWithoutDocker(
  "what the CLI finds on the machine is shown to the owner as what it found, with stand-ins for sudo and for another user",
  async () => {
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
      "Root reads every sign-in on that machine. So it can use each of them, and what you pick here only stops mistakes.",
      "If one of them counts as you, so does this agent.",
      "It can read a sign-in of yours there",
      `The one called ${hostname()} .`,
    ]) {
      expect(words).toContain(shown);
    }
    // Its own home has no sign-in of the machine's, so nothing is said about one.
    expect(added.stdout).not.toContain("sign-in is saved in");
    expect(JSON.parse(await savedBy(mike)).token).toStartWith("atm_");
    const { rows } = await database.query(
      "select root_by, cardinality(read_machine_ids) as reads from agent_sign_ins",
    );
    expect(rows).toEqual([{ root_by: "sudo", reads: 1 }]);
  },
  60_000,
);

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

test("the page with the code asks what a machine's sign-in counts as, and an agent's code never connects a machine", async () => {
  // A machine's code: the owner says what it counts as. Here, as them.
  const machine = await user("mike");
  let [device, labelled] = ["", false];
  const login = await machine.login(async (code) => {
    const path = await clients.enterCode(code);
    expect(path).toStartWith("/device");
    const page = await see(path);
    labelled = page.includes('aria-label="What this sign-in counts as"');
    device = wordsOf(page);
    await clients.connectMachine(code);
  });
  expect(login.exitCode).toBe(0);
  // The two choices are named for somebody who hears the page.
  expect(labelled).toBe(true);
  for (const said of [
    "Unnamed",
    "Count it as me",
    "An agent on that machine that can read this sign-in can then do all that you can.",
  ]) {
    expect(device).toContain(said);
  }
  expect((await machine.run("who")).stdout).toBe(
    `This call is from the owner, on ${hostname()}.\n`,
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
  const first = await user("claude", { agent: "claude-code" });
  const second = await user("claude", { agent: "claude-code" });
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
  const twin = await user("claude", { agent: name });
  await addOn(twin, name, hostname(), { "reads:linear": "allow" });
  expect((await twin.run("linear", "list-my-issues")).exitCode).toBe(0);

  const page = await see("/activity");
  // Read each ledger row from its caller label, past the time and connector icon.
  const rows = Array.from(
    page.matchAll(/<li[^>]+data-outcome="[^"]+"[^>]*>.*?<\/li>/gs),
    ([row]) =>
      wordsOf(
        row.match(/<span class="own-(?:says|name)"[\s>].*/s)?.[0] ?? "",
      ).trim(),
  );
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
    const machine = await user("claude", { agent: "claude-code" });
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
    const empty = wordsOf(visible(await left.text()));
    expect(empty).toContain("Nobody is signed in on that machine");
    // Anybody can write a link with any name in it, so the page doesn't repeat it.
    expect([name, empty.includes(name)]).toEqual([name, false]);
  }
  // The same for a name that nobody ever had.
  const never = await owner().open(machinePage("nobody-has-this"));
  expect(never.status).toBe(200);
  const words = wordsOf(visible(await never.text()));
  expect(words).toContain("No sign-in that names it works any more.");
  expect(words).not.toContain("nobody-has-this");
  // A page without a name is no page, and neither is one with a name that no machine can have.
  for (const path of [
    "/machines/one",
    "/machines/one?name=",
    machinePage("m".repeat(101)),
    "/machines/one/guard",
    `/machines/one/guard?name=${"m".repeat(101)}`,
  ]) {
    expect([path, (await owner().open(path)).status]).toEqual([path, 404]);
  }
  expect(await count("agent_sign_ins")).toBe(0);
}, 120_000);

testWithoutDocker(
  "a machine is Open while a sign-in there counts as you, Separate only by your word, and Guarded once none does",
  async () => {
    const here = machinePage();
    const badge = async () =>
      (await see(here)).match(/>(Open|Separate|Guarded)</)?.[1] ?? "none";
    /** The word next to the machine in the list. */
    const listed = async () =>
      (await see("/machines")).match(
        /class="trail">.*?ls-badge \w+">(\w+)</s,
      )?.[1] ?? "none";
    /** The badge's color in the list. */
    const tone = async () =>
      (await see("/machines")).match(/class="trail">.*?ls-badge (\w+)">/s)?.[1];
    const SEPARATE = ">Call it Separate<";
    const asOwner = `This call is from the owner, on ${hostname()}.\n`;
    const mike = await user("mike");
    expect((await mike.login()).exitCode).toBe(0);
    let page = await see(here);
    let words = wordsOf(page);
    expect(await listed()).toBe("Open");
    for (const said of [
      `Everything on ${hostname()} counts as you.`,
      "Everything, without asking.",
      "Guard this machine",
    ]) {
      expect(words).toContain(said);
    }
    expect(await badge()).toBe("Open");
    // Only the owner is there, so the word is no warning, and nobody says that nobody looked.
    expect(await tone()).toBe("neutral");
    expect(page).toMatch(/ls-badge neutral">Open</);
    for (const never of ["Never checked", "Nobody has looked", "Checked "]) {
      expect([never, words.includes(never)]).toEqual([never, false]);
    }
    // One sign-in has its own button, and needs no second one.
    expect(words).not.toContain("Sign out everything");
    // Without an agent there's nothing to call Separate.
    expect(page).not.toContain(SEPARATE);

    // An agent on a machine of its own that says it's this one. It found nothing.
    const claude = await user("claude", { agent: "claude-code" });
    await addOn(claude, "claude-code", hostname());
    page = await see(here);
    words = wordsOf(page);
    // What an agent says never makes a machine Separate. The page says that
    // nothing speaks against it, and leaves the word to the owner.
    expect(await badge()).toBe("Open");
    const NOTHING_AGAINST =
      "So nothing that was found speaks against Separate.";
    const NOT_APART = "The agents here aren't kept apart.";
    expect(words).not.toContain(NOT_APART);
    for (const said of [
      "Each agent here says it has a user or a container of its own.",
      NOTHING_AGAINST,
      "It still counts as Open. An agent's word isn't enough for more: only you can call a machine Separate.",
      "Each agent's own CLI looked when it asked to get in, and nobody else checked.",
      "If you revoke your own, the 1 agent here stays in, with what you picked.",
      "An agent says itself which machine it's on.",
    ]) {
      expect(words).toContain(said);
    }
    expect(page).toContain(SEPARATE);
    expect(await listed()).toBe("Open");
    // With the first agent there, Open is a warning.
    expect(await tone()).toBe("warning");
    expect(page).toMatch(/ls-badge warning">Open</);
    expect(words).toContain("Checked ");
    // Nothing here is put off any more.
    for (const never of ["can't yet", "built yet", "Open for now"]) {
      expect([never, words.includes(never)]).toEqual([never, false]);
      expect([never, wordsOf(await see("/machines")).includes(never)]).toEqual([
        never,
        false,
      ]);
    }

    // The owner's own word makes it Separate. Their sign-in there still counts as them.
    await owner().submit(here, SEPARATE);
    expect(await badge()).toBe("Separate");
    expect(await listed()).toBe("Separate");
    page = await see(here);
    words = wordsOf(page);
    expect(words).toContain("You called this machine Separate");
    expect(words).toContain("Your sign-in here still counts as you.");
    expect(page).toContain(">Call it Open again<");
    expect((await mike.run("who")).stdout).toBe(asOwner);

    // One next to the owner's user finds their sign-in. That makes the machine
    // Open again by itself, and the owner's word is gone with it.
    const codex = await user("codex", {
      on: mike.machineFolder,
      agent: "codex",
    });
    const codexId = await addOn(codex, "codex", hostname());
    page = await see(here);
    words = wordsOf(page);
    expect(await badge()).toBe("Open");
    expect(words).toContain(NOT_APART);
    expect(words).not.toContain(NOTHING_AGAINST);
    expect(words).toContain("The CLI of codex could read a sign-in of yours,");
    expect(words).toContain("the 2 agents here stay in");
    expect(page).not.toContain(SEPARATE);
    expect(await count("said_separate")).toBe(0);
    expect(await listed()).toBe("Open");

    // Their own button ends their own sign-in, and nothing else. Then no sign-in
    // there counts as them, so it's Guarded, whatever its agents can do.
    await owner().submit(here, ">Revoke<");
    expect((await mike.run("linear", "list-my-issues")).stderr).toBe(
      "signed_out: This machine is signed out. Run: agent-tools login\n",
    );
    expect([await isOut(claude), await isOut(codex)]).toEqual([false, false]);
    page = await see(here);
    words = wordsOf(page);
    expect(await badge()).toBe("Guarded");
    expect(await listed()).toBe("Guarded");
    for (const said of [
      `No sign-in on ${hostname()} counts as you.`,
      "A call from there without an agent's name has no sign-in, so it gets nothing.",
    ]) {
      expect(words).toContain(said);
    }
    for (const gone of [
      "Everything, without asking.",
      "could read a sign-in of yours",
      "Guard this machine",
      NOT_APART,
    ]) {
      expect([gone, words.includes(gone)]).toEqual([gone, false]);
    }
    expect(page).not.toContain(SEPARATE);
    // Both agents run as this test's user. What that means depends on where the test runs.
    const { inContainer } = await look(await standInPlaces());
    const WITHIN =
      "It stays Guarded, because none of this makes anything count as you. But the agents here aren't kept apart from each other.";
    expect(words).toContain(
      inContainer
        ? "Nobody can tell from here whether that's one container."
        : `both say they run as the user ${ME} .`,
    );
    expect(words.includes(WITHIN)).toBe(!inContainer);

    await owner().submit(here, [`value="${codexId}"`, ">Disconnect<"]);
    expect([await isOut(claude), await isOut(codex)]).toEqual([false, true]);
    expect(wordsOf(await see(here))).not.toContain(WITHIN);
    expect(await badge()).toBe("Guarded");
    expect(await listed()).toBe("Guarded");
  },
  120_000,
);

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
  // One more of the owner's there, which counts as Unnamed.
  const scripts = await user("ci", { on: mike.machineFolder });
  expect((await scripts.login(clients.connectAsUnnamed)).exitCode).toBe(0);
  // An agent that says it's here, with a request that waits for the owner.
  const claude = await user("claude", { agent: "claude-code" });
  const asks = { "reads:linear": "allow", "writes:linear": "ask" };
  await addOn(claude, "claude-code", hostname(), asks);
  const waiting = claude.start(COMMENT("ENG-18"));
  await untilSaid(waiting, WAITS);
  waiting.kill("SIGINT");
  await waiting.exited;
  expect(await statuses()).toEqual(["waiting"]);
  // The same agent's name on a machine with another name.
  const elsewhere = await user("claude", { agent: "claude-code" });
  await addOn(elsewhere, "claude-code", `${hostname()}-2`);

  // The page lists what the button ends, in words.
  const page = await see(here);
  const words = wordsOf(page);
  for (const said of [
    "This ends all of these at once, each from its next call:",
    "Your sign-in from ",
    "that counts as Unnamed. The CLI there is signed out, for whatever calls without a name.",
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
  expect(body.getAll("unnamed")).toHaveLength(1);
  expect(body.getAll("agent")).toHaveLength(1);
  expect(await isOut(scripts)).toBe(false);

  // Two sign in after the owner opened the page: one of their own, and an agent.
  const late = await user("mike");
  expect((await late.login()).exitCode).toBe(0);
  const codex = await user("codex", { agent: "codex" });
  await addOn(codex, "codex", hostname());

  const answer = await owner().open(here, { method: "POST", body });
  const after = answer.headers.get("location") ?? "";
  expect(after).toBe(`${here}&after=everything`);
  expect([
    await isOut(mike),
    await isOut(service),
    await isOut(scripts),
    await isOut(claude),
  ]).toEqual([true, true, true, true]);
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
    "Nobody is signed in on that machine",
  );
  // Nothing was deleted that the owner may want to look up: the sign-ins are
  // revoked, and the agents disconnected, Unnamed among them.
  expect(await count("machines where revoked_at is not null")).toBe(4);
  expect(await count("agents where disconnected_at is not null")).toBe(3);
  expect(await count("agent_sign_ins")).toBe(1);
}, 120_000);

// A machine where no sign-in counts as its owner.

/** What `who` says for the sign-in that counts as Unnamed, and the page that it names. */
async function asUnnamed(machine: Machine) {
  const who = await machine.run("who");
  const start = `This call is from Unnamed on ${hostname()}: this machine's own sign-in, which doesn't count as its owner.\nIt may do what its owner picked at `;
  expect(who).toEqual({
    exitCode: 0,
    stderr: "",
    stdout: expect.stringContaining(start),
  });
  const page = who.stdout.slice(start.length).trim();
  const { rows } = await database.query(
    "select id::text from agents where name = 'Unnamed' and disconnected_at is null",
  );
  expect(rows).toHaveLength(1);
  // The app's own address, and never one that a call could have chosen.
  expect(page).toMatch(/^https:\/\/[^/]+\/agents\/[0-9a-f-]{36}$/);
  expect(page).toEndWith(`/agents/${rows[0].id}`);
  return { page, agentId: String(rows[0].id) };
}

const UNNAMEDS_TOOLS = (command: string, page: string) =>
  `The sign-in on ${hostname()} counts as Unnamed, not as its owner, and only has the tools that Unnamed may use there.
If ${command} is a tool that's off for it, the owner turns it on at ${page}
`;

test("login says what the machine's sign-in became: Unnamed, unless the owner picks 'Count it as me'", async () => {
  const laptop = await user("mike");
  // As the page offers it first: Unnamed, with every tool off.
  let [device, outcome] = ["", ""];
  const login = await laptop.login(async (code) => {
    device = await see(await clients.enterCode(code));
    outcome = await clients.connectAsUnnamed(code);
  });
  expect(login.stderr).toBe("");
  const asked = wordsOf(device);
  for (const said of [
    "Not as you. Right for a machine where agents run",
    "Everything, as you, without asking.",
    "It doesn't count as you",
    "Starts with every tool off",
  ]) {
    expect(asked).toContain(said);
  }
  // Unnamed stands first, and is what a press without a pick sends.
  expect(asked.indexOf("Not as you.")).toBeLessThan(
    asked.indexOf("Everything, as you, without asking."),
  );
  const [picked = ""] = device.match(/<input[^>]* name="as"[^>]*>/) ?? [];
  expect(picked).toContain('value="unnamed"');
  expect(asked).not.toContain("This gives everything, as you");
  expect(outcome).toContain("<h1>Connected, as Unnamed</h1>");

  const { page, agentId } = await asUnnamed(laptop);
  expect(outcome).toContain(`href="/agents/${agentId}"`);
  const code = codeIn(login.stdout) ?? "";
  expect(login.stdout).toBe(
    `Open ${stack.app}/device?user_code=${code}
Check that the page shows this code: ${code}
The page asks what this sign-in counts as: "Unnamed", or "Count it as me".
Waiting for you to connect this machine...
Signed in as ${hostname()}.
A call from here counts as Unnamed, not as you. It may do what you picked for Unnamed on this machine.
You change that at ${page}
To count as you here, run agent-tools login again and pick "Count it as me".
`,
  );
  // It never was the owner's. For a version from before this one, it's a machine that's signed out.
  expect(JSON.parse(await savedBy(laptop)).token).toStartWith("atm_");
  expect(await count("machines")).toBe(1);
  expect(await count("machines where revoked_at is null")).toBe(0);
  expect(await count("agent_sign_ins where from_machine_id is not null")).toBe(
    1,
  );

  // Every tool is off until the owner turns one on, and the CLI says where.
  const off = await laptop.run("linear", "list-my-issues");
  expect([off.exitCode, off.stdout]).toEqual([1, ""]);
  expect(off.stderr).toContain(UNNAMEDS_TOOLS("linear list-my-issues", page));
  expect((await laptop.run("--help")).stdout).not.toContain("linear (");
  expect(await count("activity")).toBe(0);
  // The machine's page says the same, with a button for this sign-in alone.
  const here = machinePage();
  const machines = wordsOf(await see(here));
  for (const said of [
    "Guarded",
    `No sign-in on ${hostname()} counts as you.`,
    "A call from there without an agent's name counts as Unnamed, and may do what you picked for it.",
    "Whatever calls without a name. Signed in as Unnamed ",
  ]) {
    expect(machines).toContain(said);
  }
  expect(wordsOf(await see("/machines"))).not.toContain("Revoked");

  // A second one there joins the Unnamed that's there. The page says what it gets.
  const scripts = await user("ci", { on: laptop.machineFolder });
  let second = "";
  const joined = await scripts.login(async (code) => {
    second = wordsOf(await see(await clients.enterCode(code)));
    await clients.connectAsUnnamed(code);
  });
  expect(second).toContain("May do what Unnamed may on that machine now");
  expect(second).not.toContain("Starts with every tool off");
  expect(joined.stdout).toContain(`You change that at ${page}\n`);
  expect(await count("agents")).toBe(1);
  expect(await count("agent_sign_ins")).toBe(2);

  // "Count it as me": everything, as the owner, and the CLI says so.
  const mine = await user("me", { on: laptop.machineFolder });
  let third = "";
  const counted = await mine.login(async (code) => {
    third = await clients.connectMachine(code);
  });
  expect(third).toContain("<h1>Connected, as you</h1>");
  expect(counted.stdout).toEndWith(
    `Signed in as ${hostname()}.\nA call from here counts as you, with no limits.\n`,
  );
  expect((await mine.run("who")).stdout).toBe(
    `This call is from the owner, on ${hostname()}.\n`,
  );
  expect((await mine.run("linear", "list-my-issues")).exitCode).toBe(0);
  // The others there are what they were.
  await asUnnamed(laptop);
  await asUnnamed(scripts);
  expect((await see(here)).match(/>(Open|Separate|Guarded)</)?.[1]).toBe(
    "Open",
  );

  // The sign-in that Home Connection runs with never meets that pick. Its link
  // says what it's for, and the page asks nothing.
  const service = await user("agent-tools", { on: laptop.machineFolder });
  let question = "";
  const forHome = await service.login(
    async (shown) => {
      const browser = owner();
      const matches = await browser.submit(
        `/device?user_code=${shown}&for=home-connection`,
        'name="matches"',
        { matches: "yes" },
      );
      const path = matches.response.headers.get("location") ?? "";
      question = visible(await (await browser.open(path)).text());
      await browser.submit(path, 'name="answer"', { answer: "connected" });
    },
    ["--app", stack.app, "--for", "home-connection"],
  );
  expect(forHome.stderr).toBe("");
  const shown = codeIn(forHome.stdout) ?? "";
  expect(forHome.stdout).toBe(
    `Open ${stack.app}/device?user_code=${shown}&for=home-connection
Check that the page shows this code: ${shown}
Waiting for you to connect this machine...
Signed in as ${hostname()}.
It's only for Home Connection, and can't use any tool.
`,
  );
  expect(wordsOf(question)).toContain("Only for Home Connection");
  expect(wordsOf(question)).not.toContain("Count it as me");
  expect(question).not.toMatch(/<input[^>]* name="as"/);
  expect(await count("machines where is_home_connection")).toBe(1);
  expect(await count("agents")).toBe(1);
  expect(await count("agent_sign_ins")).toBe(2);
  // Any other word after --for is an error, before anything is asked.
  expect(await service.run("login", "--for", "me")).toEqual({
    exitCode: 1,
    stdout: "",
    stderr:
      "invalid_input: --for only takes home-connection. Nothing was done.\n",
  });
}, 120_000);

test("guard shows and checks the preset's API settings as services become offered", async () => {
  const mike = await user("mike");
  expect((await mike.login()).exitCode).toBe(0);
  await see("/agents");
  const guardPage = `/machines/one/guard?${new URLSearchParams({ name: hostname() })}`;
  const {
    rows: [preset],
  } = await database.query(
    "select id, permissions from presets where user_id = $1 and name = 'Standard'",
    [OWNER],
  );
  const group = "spotify/player";
  const tool = "spotify_api_seek_to_position_in_currently_playing_track";
  const permissions = {
    ...preset.permissions,
    groups: { [group]: { reads: "off", writes: "allow", upTo: 1 } },
    tools: { ...preset.permissions.tools, [tool]: "off" },
    toolVersions: { [tool]: 1 },
  };
  const update = (permissions: object) =>
    database.query("update presets set permissions = $1 where id = $2", [
      permissions,
      preset.id,
    ]);
  await update(permissions);
  try {
    const page = await see(guardPage);
    expect(wordsOf(page)).not.toContain("From the services' APIs");
    const body = new FormData();
    for (const [name, value] of findForm(page, ">Count as Unnamed<").untouched)
      body.append(name, value);
    await stack.deploy({ ...APPS, spotify: FAKE_SPOTIFY_APP });

    const refused = await owner().open(guardPage, { method: "POST", body });
    const where = refused.headers.get("location") ?? "";
    expect(where).toEndWith("&problem=preset");
    expect(await count("agents")).toBe(0);

    const shown = wordsOf(await see(where));
    for (const words of [
      "The preset changed. Open the page again.",
      "From the services' APIs",
      "Spotify · Playback and devices",
      "Reads Off · Writes Allow",
      "Spotify · Seek To Position Off",
    ])
      expect(shown).toContain(words);
    const own = wordsOf(await see(`/agents/presets/${preset.id}`));
    expect(own).toContain("Reads Off · Writes Allow");
    expect(own).toContain("Spotify · Seek To Position Off");

    const { response } = await owner().submit(where, ">Count as Unnamed<");
    expect(response.headers.get("location")).toEndWith("&after=guarded");
    const { rows } = await database.query(
      "select tool, setting, since from agent_tools where tool = any($1) order by tool",
      [[`api:${group}:writes`, tool]],
    );
    expect(rows).toEqual([
      { tool: `api:${group}:writes`, setting: "allow", since: 1 },
      { tool, setting: "off", since: 1 },
    ]);
  } finally {
    await update(preset.permissions);
    await stack.deploy(APPS);
  }
}, 60_000);

test("the owner guards a machine: a page says first what changes, and then their sign-in there is Unnamed's, from its next call", async () => {
  const here = machinePage();
  const guardPage = `/machines/one/guard?${new URLSearchParams({ name: hostname() })}`;
  const asOwner = `This call is from the owner, on ${hostname()}.\n`;
  const mike = await user("mike");
  expect((await mike.login()).exitCode).toBe(0);
  const saved = await savedBy(mike);
  const token: string = JSON.parse(saved).token;
  // The page distinguishes a converted sign-in from one created as Unnamed at the same time.
  await database.query(
    "update machines set created_at = now() - interval '1 minute' where token_hash = $1",
    [hashOf(token)],
  );
  expect((await mike.run("linear", "list-my-issues")).exitCode).toBe(0);

  // The machine's page only leads to the one that says what changes.
  expect(await see(here)).toContain(`href="${guardPage}"`);
  // A link can say that the machine was guarded. While a sign-in there counts as the owner, the page doesn't.
  const linked = wordsOf(await see(`${here}&after=guarded`));
  expect(linked).toContain("Guard this machine");
  expect(linked).not.toContain("Nothing here counts as you any more");
  const before = wordsOf(await see(guardPage));
  for (const said of [
    `Guard ${hostname()}`,
    "What counts as Unnamed from then on",
    "Your sign-in from ",
    "You pick below what Unnamed may do.",
    "Only what's listed here changes.",
    "Your scripts there are Unnamed from their next call.",
    "So are you, when you type there.",
    "Pause all agents stops Unnamed too.",
    "From this machine, you can no longer",
    "Answer a tool's question in the terminal.",
    "Check your connectors with agent-tools status.",
    "Run agent-tools serve by hand.",
    "Install, check or remove Home Connection with agent-tools home-connection.",
    "No button takes this back",
  ]) {
    expect(before).toContain(said);
  }
  // Reading it changed nothing.
  expect((await mike.run("who")).stdout).toBe(asOwner);
  expect(await count("agents")).toBe(0);

  // The button, with what Unnamed may do there: Linear's reads, and its writes on Ask.
  const { response } = await owner().submit(guardPage, ">Count as Unnamed<", {
    "reads:linear": "allow",
    "writes:linear": "ask",
  });
  expect(response.headers.get("location")).toBe(`${here}&after=guarded`);

  // Nothing on the machine changed. The same sign-in is Unnamed's now.
  expect(await savedBy(mike)).toBe(saved);
  const { page, agentId } = await asUnnamed(mike);
  // A version from before this one finds no machine with that token. So a
  // rollback signs it out, and never makes it the owner's again.
  expect(await count("machines where revoked_at is null")).toBe(0);
  expect(await count("agent_sign_ins where from_machine_id is not null")).toBe(
    1,
  );

  // It reads, as an agent, and Activity says whose call it was.
  expect((await mike.run("linear", "list-my-issues")).exitCode).toBe(0);
  const { rows } = await database.query(
    "select machine_id is not null as is_machine, agent_id::text from activity order by agent_id is not null",
  );
  expect(rows).toEqual([
    { is_machine: true, agent_id: null },
    { is_machine: false, agent_id: agentId },
  ]);
  // A write waits for the owner in Approvals, as any agent's does.
  const waiting = mike.start(COMMENT("ENG-18"));
  await untilSaid(waiting, WAITS);
  waiting.kill("SIGINT");
  await waiting.exited;
  expect(await statuses()).toEqual(["waiting"]);
  expect(wordsOf(await see("/approvals"))).toContain("Unnamed");
  // A tool that Unnamed doesn't have isn't there for it, and the CLI says where the owner changes that.
  const missing = await mike.run("vercel", "list-projects");
  expect([missing.exitCode, missing.stdout]).toEqual([1, ""]);
  expect(missing.stderr).toContain(
    UNNAMEDS_TOOLS("vercel list-projects", page),
  );

  // What's only for the owner's own sign-in is refused, with where it's done instead. Whatever calls
  // without a name reads this, an agent too: so it doesn't say how a sign-in counts as the owner.
  const app = page.slice(0, page.indexOf("/agents/"));
  expect(await mike.run("status")).toEqual({
    exitCode: 1,
    stdout: "",
    stderr: `not_allowed: The sign-in on ${hostname()} counts as Unnamed, not as you.
So it can't check your connectors. They're at ${app}/connectors
`,
  });
  const atHome = await fetch(`${stack.app}/api/home-box/status`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect([atHome.status, await atHome.text()]).toEqual([
    403,
    `The sign-in on ${hostname()} counts as Unnamed, not as you.\nSo it can't set up or check Home Connection.`,
  ]);

  // The machine's page says what became of the sign-in, and no longer offers the button.
  const after = wordsOf(await see(`${here}&after=guarded`));
  for (const said of [
    "Nothing here counts as you any more",
    "Guarded",
    "Was your sign-in from ",
    "Counts as Unnamed since ",
    "A call from there without an agent's name counts as Unnamed, and may do what you picked for it.",
  ]) {
    expect(after).toContain(said);
  }
  for (const gone of ["Guard this machine", "Everything, without asking."]) {
    expect([gone, after.includes(gone)]).toEqual([gone, false]);
  }
  // It isn't among the revoked ones: it works, as Unnamed's.
  expect(wordsOf(await see("/machines"))).not.toContain("Revoked");
  // With nothing left there that counts as the owner, the page has nothing to change.
  expect(wordsOf(await see(guardPage))).toContain(
    "No sign-in on that machine counts as you",
  );

  // Nothing takes it back. To count as themselves there, the owner signs in
  // anew and says so, which is another sign-in.
  let device = "";
  const again = await mike.login(async (code) => {
    device = wordsOf(await see(await clients.enterCode(code)));
    await clients.connectMachine(code);
  });
  expect(device).toContain("May do what Unnamed may on that machine now");
  expect(again.stdout).toEndWith(
    `Signed in as ${hostname()}.\nA call from here counts as you, with no limits.\n`,
  );
  expect(JSON.parse(await savedBy(mike)).token).not.toBe(token);
  expect((await mike.run("who")).stdout).toBe(asOwner);
  // The one from before is still Unnamed's, for whoever kept a copy, until its own button ends it.
  expect(await whoIs(token)).toMatchObject({ is: "agent", unnamed: true });
  expect((await see(here)).match(/>(Open|Separate|Guarded)</)?.[1]).toBe(
    "Open",
  );
  await owner().submit(here, 'that counts as Unnamed"');
  expect(await whoIs(token)).toBe(401);
  expect((await mike.run("who")).stdout).toBe(asOwner);
  // It was the last of Unnamed's there, so what Unnamed asked for ended with it.
  expect(await statuses()).toEqual(["cancelled"]);
  expect(await count("agent_sign_ins")).toBe(0);
}, 120_000);

test("agent add makes the agent's own app name it: Claude Code's settings get one line, and Codex hears which to add", async () => {
  const LINE = '"env": { "AGENT_TOOLS_AGENT": "claude-code" }';
  const machine = await user();
  const settings = join(machine.home, ".claude/settings.json");
  await mkdir(dirname(settings));
  const before = `${JSON.stringify({ model: "opus", env: { EDITOR: "vim" } })}\n`;
  await writeFile(settings, before);

  // It says first what it would do. The owner says no: the file is as it was.
  let whileItWaits = "";
  const refused = await add(machine, "claude-code", async (code) => {
    whileItWaits = await readFile(settings, "utf8");
    await deny(code);
  });
  expect(refused.stdout).toContain(
    `  note  Once claude-code is in, this adds one line to Claude Code's settings,
        so that every command that Claude Code runs names it:
          ${LINE}
        in ${settings}. The rest of that file stays as it is.
        To leave the file alone: --no-settings
`,
  );
  expect([whileItWaits, await readFile(settings, "utf8")]).toEqual([
    before,
    before,
  ]);

  // Once it's in, the line is there, and the rest of the file is kept.
  const added = await add(machine, "claude-code");
  expect(added.stderr).toBe("");
  expect(added.stdout).toContain(
    `claude-code on boris is in.
Claude Code's settings now name it: ${settings}
A session that's open may need a restart to see that.
A call that names nobody has no sign-in here.
To see whether it works, run this from inside the agent: agent-tools who
`,
  );
  const written = JSON.parse(await readFile(settings, "utf8"));
  expect(written).toEqual({
    model: "opus",
    env: { EDITOR: "vim", AGENT_TOOLS_AGENT: "claude-code" },
  });
  // What runs with those values names the agent, and is the agent.
  const inside = await user("claude", {
    on: machine.machineFolder,
    env: written.env,
  });
  expect((await inside.run("who")).stdout).toBe(
    `This call is from claude-code on boris, as ${ME}.\n`,
  );

  // Asking again finds the line, says so before it asks, and writes nothing.
  const there = await readFile(settings, "utf8");
  const again = await add(machine, "claude-code");
  expect(again.stdout).not.toContain("this adds one line");
  expect(again.stdout).toContain(
    `  note  Claude Code's settings name claude-code already, so they stay as they are:
        ${settings}
`,
  );
  expect(again.stdout).toContain(
    `Claude Code's settings name it already: ${settings}\n`,
  );
  expect(await readFile(settings, "utf8")).toBe(there);

  // With --no-settings the file stays as it is, and the command says what to add by hand.
  const other = await user();
  const others = join(other.home, ".claude/settings.json");
  await mkdir(dirname(others));
  await writeFile(others, before);
  const left = await add(other, "claude-code", undefined, [
    ...["--machine", "boris-2", "--app", stack.app],
    "--no-settings",
  ]);
  expect(left.stdout).not.toContain("this adds one line");
  expect(left.stdout).toContain(
    `claude-code on boris-2 is in.
Claude Code's settings were left alone.
To make every command that Claude Code runs name it, add this to ${others}:
  ${LINE}
`,
  );
  expect(await readFile(others, "utf8")).toBe(before);

  // Codex: the command prints the lines, and touches nothing of Codex's.
  const codex = await user("codex");
  const forCodex = await add(codex, "codex");
  expect(forCodex.stdout).toContain(
    `codex on boris is in.
To make every command that Codex runs name it, add this to ~/.codex/config.toml:
  [shell_environment_policy]
  set = { AGENT_TOOLS_AGENT = "codex" }
If that file has a [shell_environment_policy] already, add the value to its "set".
A call that names nobody has no sign-in here.
Set AGENT_TOOLS_AGENT=codex once where codex runs, and every call from there is codex's.
To see whether it works, run this from inside the agent: agent-tools who
`,
  );
  expect(await readdir(codex.home)).not.toContain(".codex");
}, 120_000);
