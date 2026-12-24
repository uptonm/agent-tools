import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import { REPO } from "./fake-github-data";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { callAs } from "./mcp-caller";

// A tool that runs on Allow, and still asks for some of its calls: a file that
// goes straight onto the default branch. On a real Postgres and a fake GitHub.

const WRITE = "github_write_file";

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
  const { listRequests, readRequest } = await import(
    "../apps/mcp/db/approvals"
  );
  const { saveConnection } = await import("../apps/mcp/db/connections");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  return {
    ...{ ...agents, ...decide, listRequests, readRequest },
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
  await app.changeFields(OWNER, "github", () => ({ defaultRepo: REPO }));
  const returnsTo = "https://agent.example";
  const agent = { clientId: randomUUID(), name: "Muse", returnsTo };
  await app.addAgent(OWNER, agent);
  const { rows } = await database.query("select id from agents");
  agentId = rows[0].id;
  await app.allowAgent(OWNER, agentId);
}, 60_000);

afterAll(async () => {
  undo();
  await stop();
  await fake.stop();
});

beforeEach(async () => {
  fake.made.length = 0;
  await app.setLevels(OWNER, agentId, [["github", "allow"]]);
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
  const { text } = await call(WRITE, input);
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

test("a file on the default branch waits for the owner, whichever way the agent sends it", async () => {
  const input = file();
  for (const [name, sent] of [
    [WRITE, input],
    [WRITE, { ...input, branch: "main" }],
    ["call_tool", { name: WRITE, input }],
  ] as const) {
    const { isError, text } = await call(name, sent);
    expect(isError).toBe(true);
    expect(text).toStartWith("approval_required: The owner has to approve");
  }
  // One for the branch by its name, and one for leaving it out.
  expect(await waiting()).toEqual([WRITE, WRITE]);
  // Without its yes, the agent only hears what would happen.
  const { text } = await call(WRITE, { ...file(), confirm: false });
  expect(text).toStartWith("confirmation_required:");
  expect(text).toContain("the owner approves every file");
  expect(await waiting()).toHaveLength(2);
  expect(fake.made).toEqual([]);
});

test("it runs once after the owner's yes, and the next one asks again", async () => {
  const { id, preview, approve } = await ask(file());
  expect(preview).toStartWith(
    "main is the default branch, and the owner approves every file that goes straight onto it.\nThis adds notes/",
  );
  expect(written()).toEqual([]);
  const answers = await Promise.all([approve(), approve(), approve()]);
  expect(answers.filter((answer) => "result" in answer)).toHaveLength(1);
  expect(written()).toEqual(["main"]);
  const answer = await call("get_approval_result", { request: id });
  expect(answer.isError).toBe(false);
  await ask(file());
  expect(written()).toEqual(["main"]);
});

test("on Ask, merging and a file on any branch wait too, and on Look nothing changes", async () => {
  await app.setLevels(OWNER, agentId, [["github", "ask"]]);
  const calls = [
    ["github_merge_pr", { pr: "3", confirm: true }],
    [WRITE, file({ branch: "feature/x" })],
  ] as const;
  for (const [name, input] of calls) {
    expect((await call(name, input)).text).toStartWith("approval_required:");
  }
  await app.setLevels(OWNER, agentId, [["github", "read"]]);
  for (const [name, input] of calls) {
    expect((await call(name, input)).text).toStartWith("not_allowed:");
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
  const result = await app.callTool(caller, "cli", WRITE, file());
  expect(result.ok).toBe(true);
  expect(written()).toEqual(["main"]);
});
