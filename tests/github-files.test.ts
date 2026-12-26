import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { standard } from "../apps/mcp/access/presets";
import { startInProcess } from "./app-in-process";
import { columnsOf } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import { REPO, repo } from "./fake-github-data";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { callAs } from "./mcp-caller";
import { switchAllOn } from "./switch-repos-on";

// Writing a file is two tools, so that the one for the default branch can be on
// Ask while the other one runs. On a real Postgres and a fake GitHub.

const WRITE = "github_write_file";
const WRITE_ON_MAIN = "github_write_file_to_default_branch";

const fake = startFakeGithub();
let undo: () => void;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let database: Awaited<ReturnType<typeof startInProcess>>["database"];
let agentId: string;

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const decide = await import("../apps/mcp/approvals/decide");
  const requests = await import("../apps/mcp/db/approvals");
  const { connectionVersion } = await import(
    "../apps/mcp/approvals/connection-version"
  );
  const { saveConnection } = await import("../apps/mcp/db/connections");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  return {
    ...{ ...agents, ...decide, ...requests, connectionVersion },
    ...{ saveConnection, changeFields, callTool },
  };
}

beforeAll(async () => {
  undo = rerouteGithub(fake.url);
  const { app: installed, pem } = fake.register({ permissions: PERMISSIONS });
  installed.isInstalled = true;
  process.env.GITHUB_APP_ID = String(installed.id);
  process.env.GITHUB_PRIVATE_KEY = pem;
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  await app.saveConnection(OWNER, "github", {
    installationId: `${installed.id * 10}`,
  });
  await switchAllOn(database, OWNER);
  await app.changeFields(OWNER, "github", () => ({ defaultRepo: REPO }));
  const returnsTo = "https://agent.example";
  const agent = { clientId: randomUUID(), name: "Muse", returnsTo };
  await app.addAgent(OWNER, agent);
  const { rows } = await database.query("select id from agents");
  agentId = rows[0].id;
  await app.allowAgent(OWNER, agentId, standard());
}, 60_000);

afterAll(async () => {
  undo();
  await stop();
  await fake.stop();
});

beforeEach(async () => {
  fake.made.length = 0;
  await app.changePermissions(
    OWNER,
    agentId,
    ...columnsOf("github", "allow", "allow"),
    { tool: WRITE_ON_MAIN, setting: "ask" },
  );
});

async function call(name: string, input: object) {
  const caller = await app.findAgent(OWNER, agentId);
  if (!caller) throw new Error("No such agent.");
  return callAs(caller, name, input);
}

let files = 0;
/** A file that wasn't sent before, because the same call again is the same request. */
const file = (more: object = {}) => ({
  ...{ path: `notes/${files++}.md`, content: "A", message: "Add a note" },
  ...{ confirm: true, ...more },
});

/** The branches that got a commit. */
const written = () =>
  fake.made.map(({ body }) => (Object(body) as { branch?: string }).branch);

const waiting = async () =>
  (await app.listRequests(OWNER, ["waiting"])).map(({ tool }) => tool);

/** Asks. Returns the request's ID, what the owner reads, and what approving it takes. */
async function ask(input: object) {
  const { text } = await call(WRITE_ON_MAIN, input);
  expect(text).toStartWith("approval_required:");
  const [id = ""] = text.match(/[0-9a-f-]{36}/) ?? [];
  const request = await app.readRequest(OWNER, id);
  const shown = request && (await app.describeRequest(request));
  const approve = () => app.approve(OWNER, id, shown?.seen ?? "");
  return { id, preview: shown?.preview, approve };
}

test("a file on another branch, a branch and a merge run without asking", async () => {
  for (const [name, input] of [
    [WRITE, file({ branch: "feature/x" })],
    ["github_create_branch", { branch: "fix/y", confirm: true }],
    ["github_merge_pr", { pr: "3", confirm: true }],
  ] as const) {
    const { isError, text } = await call(name, input);
    expect({ name, text, isError }).toMatchObject({ name, isError: false });
  }
  expect(fake.made).toHaveLength(3);
  expect(await waiting()).toEqual([]);
});

test("a file on the default branch waits for the owner, and has no other way there", async () => {
  const input = file();
  for (const [name, sent] of [
    [WRITE_ON_MAIN, input],
    ["call_tool", { name: WRITE_ON_MAIN, input }],
  ] as const) {
    const { isError, text } = await call(name, sent);
    expect(isError).toBe(true);
    expect(text).toStartWith("approval_required: The owner has to approve");
  }
  // GitHub still takes the name that it had before.
  for (const branch of ["main", "master"]) {
    const { text } = await call(WRITE, { ...input, branch });
    expect(text).toStartWith("invalid_input: main is the default branch of");
  }
  expect((await call(WRITE, input)).text).toStartWith("invalid_input:");
  expect(await waiting()).toEqual([WRITE_ON_MAIN]);
  expect(fake.made).toEqual([]);
});

test("it runs once after the owner's yes, and the next one asks again", async () => {
  const { id, preview, approve } = await ask(file());
  expect(preview).toStartWith("This adds notes/");
  expect(preview).toContain("this goes live");
  expect(written()).toEqual([]);
  const answers = await Promise.all([approve(), approve(), approve()]);
  expect(answers.filter((answer) => "result" in answer)).toHaveLength(1);
  expect(written()).toEqual(["main"]);
  const answer = await call("get_approval_result", { request: id });
  expect(answer.isError).toBe(false);
  await ask(file());
  expect(written()).toEqual(["main"]);
});

test("a yes to a call in a repo that was switched off since then writes nothing", async () => {
  const { id, approve } = await ask(file());
  await database.query("delete from connection_picks where item_id = $1", [
    String(repo.id),
  ]);
  const off = `${REPO} isn't switched on for Agent Tools.`;
  const refused = { message: expect.stringContaining(off) };
  try {
    // The page can't show it any more, and a press on a page from before doesn't count.
    const request = await app.readRequest(OWNER, id);
    if (!request) throw new Error("It's gone.");
    await expect(app.describeRequest(request)).rejects.toMatchObject(refused);
    await expect(approve()).rejects.toMatchObject(refused);
    const { text } = await call(WRITE, file({ branch: "fix/y" }));
    expect(text).toStartWith(`not_allowed: ${off}`);
    expect(fake.made).toEqual([]);
  } finally {
    await switchAllOn(database, OWNER);
  }
});

test("a request from when it was one tool never writes to the default branch, and can be denied", async () => {
  const save = async (input: object) => {
    const saved = await app.saveRequest({
      ...{ userId: OWNER, agentId, service: "github", tool: WRITE, input },
      connection: await app.connectionVersion(OWNER, "github"),
    });
    return saved?.id ?? "";
  };
  // It left the branch out, and the tool doesn't take that any more.
  const withoutBranch = await save(file());
  expect(await app.approve(OWNER, withoutBranch, "seen")).toEqual({
    status: "cancelled",
  });
  const onMain = await save(file({ branch: "main" }));
  await expect(app.approve(OWNER, onMain, "seen")).rejects.toMatchObject({
    message: expect.stringContaining("main is the default branch"),
  });
  expect(await app.deny(OWNER, onMain)).toEqual({ status: "denied" });
  expect(fake.made).toEqual([]);
});

test("Writes on Ask holds back both, and Writes on Off refuses them", async () => {
  const calls = [
    ["github_merge_pr", { pr: "3", confirm: true }],
    [WRITE, file({ branch: "feature/x" })],
    [WRITE_ON_MAIN, file()],
  ] as const;
  for (const [writes, code] of [
    ["ask", "approval_required:"],
    ["off", "not_allowed:"],
  ] as const) {
    await app.changePermissions(
      OWNER,
      agentId,
      ...columnsOf("github", "allow", writes),
      { tool: WRITE_ON_MAIN, setting: undefined },
    );
    for (const [name, input] of calls) {
      expect((await call(name, input)).text).toStartWith(code);
    }
  }
  expect(await waiting()).toEqual([]);
  expect(fake.made).toEqual([]);
});

test("the owner's own machine isn't asked", async () => {
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'laptop', 'linux', 'hash') returning id",
    [OWNER],
  );
  const machineId = rows[0].id;
  const caller = { kind: "machine", userId: OWNER, machineId } as const;
  const result = await app.callTool(caller, "cli", WRITE_ON_MAIN, file());
  expect(result.ok).toBe(true);
  expect(written()).toEqual(["main"]);
});
