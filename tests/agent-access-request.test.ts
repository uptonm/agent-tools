import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { ToolResult } from "@agent-tools/internal";
import { startInProcess } from "./app-in-process";
import { addAgent, requestIn } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { countMessages, FAKE_BOT_TOKEN, FAKE_GUILD } from "./fake-discord";

// Real calls, approval transactions and access records on an isolated database.
const REQUEST = "self_request_tool_access";
const LIST = "self_list_tools";
const SEND = "discord_send_message";
const reason = "I need to send the owner a daily report.";
const input = { tool: SEND, access: "allow", reason, confirm: true };

let fixture: Awaited<ReturnType<typeof startInProcess>>;
let app: Awaited<ReturnType<typeof load>>;
let id: string;

async function load() {
  return {
    ...(await import("../apps/mcp/db/agents")),
    ...(await import("../apps/mcp/db/agent-access")),
    ...(await import("../apps/mcp/db/approvals")),
    ...(await import("../apps/mcp/db/key-store")),
    ...(await import("../apps/mcp/approvals/decide")),
    ...(await import("../apps/mcp/approvals/answer")),
    ...(await import("../apps/mcp/calls/call-tool")),
    ...(await import("../apps/mcp/calls/run-tool")),
    ...(await import("../apps/mcp/access/may-call")),
    ...(await import("../apps/mcp/access/api-catalog")),
  };
}

beforeAll(async () => {
  fixture = await startInProcess();
  app = await load();
  await app.changeFields(OWNER, "discord", () => ({
    botToken: FAKE_BOT_TOKEN,
    guildId: FAKE_GUILD,
  }));
}, 60_000);
afterAll(() => fixture.stop());

beforeEach(async () => {
  id = await addAgent(fixture.database, "Muse");
  await app.changePermissions(
    OWNER,
    id,
    { tool: LIST, setting: "allow" },
    { tool: REQUEST, setting: "ask" },
  );
});

async function caller(agent = id) {
  const found = await app.findAgent(OWNER, agent);
  if (!found) throw new Error("Missing agent.");
  return found;
}

const call = async (args: object = input) =>
  app.callTool(await caller(), "mcp", REQUEST, args);
const current = async (tool = SEND) =>
  (await caller()).permissions.tools.get(tool);
async function ask(args: object = input) {
  const result = await call(args);
  expect(result).toMatchObject({ error: { code: "approval_required" } });
  const request = requestIn(result);
  const pending = await app.readRequest(OWNER, request);
  if (!pending) throw new Error("No approval.");
  const shown = await app.describeRequest(pending);
  if (!shown) throw new Error("Missing preview.");
  return { request, ...shown };
}
function output<T>(result: ToolResult) {
  if (!result.ok) throw new Error(result.error.message);
  return result.output as T;
}

test("a named agent must have permission and confirm a single valid increase", async () => {
  const found = await app.findTool(OWNER, REQUEST);
  if (!found) throw new Error("Missing access request tool.");
  expect(found.tool).toMatchObject({
    startsOff: true,
    mostIs: "ask",
    effect: "destructive",
  });
  expect(
    app.mayCall(
      { kind: "machine", userId: OWNER, machineId: randomUUID() },
      found.toolbox,
      found.tool,
    ),
  ).toBe("refuse");
  await app.changePermissions(OWNER, id, { tool: REQUEST, setting: "off" });
  expect(await call()).toMatchObject({ error: { code: "not_allowed" } });
  await app.changePermissions(OWNER, id, { tool: REQUEST, setting: "allow" });
  expect(app.mayCall(await caller(), found.toolbox, found.tool)).toBe("ask");
  expect(await call({ ...input, confirm: false })).toMatchObject({
    error: { code: "confirmation_required" },
  });
  for (const patch of [
    { agentId: randomUUID() },
    { reason: " " },
    { reason: "a".repeat(1001) },
    { access: "off" },
    { access: undefined },
    { tool: "does_not_exist" },
    { tool: REQUEST },
    { tool: "specs_propose_change" },
  ]) {
    const result = await call({ ...input, ...patch });
    expect(result).toMatchObject({ error: { code: "invalid_input" } });
  }
  expect(await current()).toBeUndefined();
  expect(
    (await app.listRequests(OWNER, ["waiting"])).filter(
      (r) => r.agentId === id,
    ),
  ).toHaveLength(0);
});

test("one approval changes only that agent's tool, never calls it, and cannot re-grant after revocation", async () => {
  const other = await addAgent(fixture.database, "Another");
  const before = await app.listAgentAccess(OWNER, id);
  const messages = countMessages();
  const [{ request, seen, preview }, duplicate] = await Promise.all([
    ask(),
    ask(),
  ]);
  expect(duplicate.request).toBe(request);
  expect(preview).toContain(SEND);
  expect(await current()).toBeUndefined();
  expect(await app.readRequest("user_other", request)).toBeUndefined();
  const results = await Promise.all([
    app.approve(OWNER, request, seen),
    app.approve(OWNER, request, seen),
  ]);
  expect(
    results.filter((result) => "result" in result && result.result?.ok),
  ).toHaveLength(1);
  expect(await app.listAgentAccess(OWNER, id)).toHaveLength(before.length + 1);
  expect(await current()).toBe("allow");
  expect((await caller(other)).permissions.tools.has(SEND)).toBe(false);
  expect(
    (await caller()).permissions.tools.get("discord_add_reaction"),
  ).toBeUndefined();
  expect(await current(REQUEST)).toBe("ask");
  expect(
    await app.callTool(await caller(), "mcp", LIST, {
      service: "discord",
      tool: SEND,
    }),
  ).toMatchObject({
    ok: true,
    output: { groups: [{ tools: [{ name: SEND, access: "allow" }] }] },
  });
  expect(countMessages()).toBe(messages);
  expect((await app.getAnswer(await caller(), { request })).ok).toBe(true);
  await app.changePermissions(OWNER, id, { tool: SEND, setting: "off" });
  await app.approve(OWNER, request, seen);
  expect(await current()).toBe("off");
  expect((await ask()).request).not.toBe(request);
  expect(await current()).toBe("off");
});

test("Ask requires approval on each call and a stale preview cannot override an owner change", async () => {
  const first = await ask({ ...input, access: "ask" });
  expect(await app.approve(OWNER, first.request, first.seen)).toMatchObject({
    status: "done",
    result: { ok: true },
  });
  expect(await current()).toBe("ask");
  expect(
    await call({ ...input, access: "ask", reason: "Another reason." }),
  ).toMatchObject({
    error: { code: "invalid_input" },
  });
  const second = await ask();
  await app.changePermissions(OWNER, id, { tool: SEND, setting: "off" });
  expect(await app.approve(OWNER, second.request, second.seen)).toMatchObject({
    status: "cancelled",
  });
  expect(await current()).toBe("off");
});

test("an explicit Off set after the preview wins over the pending grant, even if the tool had inherited Off", async () => {
  const { request, seen } = await ask();
  const target = await app.findTool(OWNER, REQUEST);
  if (!target?.tool.describe) throw new Error("Missing access preview.");
  const describe = target.tool.describe.bind(target.tool);
  const race = spyOn(target.tool, "describe").mockImplementation(
    async (...args) => {
      const preview = await describe(...args);
      await app.changePermissions(OWNER, id, { tool: SEND, setting: "off" });
      return preview;
    },
  );
  try {
    expect(await app.approve(OWNER, request, seen)).toMatchObject({
      status: "changed",
    });
    expect(await current()).toBe("off");
  } finally {
    race.mockRestore();
  }
});

test("a denial grants nothing, even when an old approval button is pressed", async () => {
  const { request, seen } = await ask();
  await app.deny(OWNER, request);
  expect(await app.approve(OWNER, request, seen)).toMatchObject({
    status: "denied",
  });
  expect(await app.getAnswer(await caller(), { request })).toMatchObject({
    ok: true,
    output: { status: "denied" },
  });
  expect(await current()).toBeUndefined();
});

test("an unnamed machine cannot request a grant even with the request tool enabled", async () => {
  const unnamed = await addAgent(fixture.database, "Unnamed");
  await app.changePermissions(
    OWNER,
    unnamed,
    { tool: LIST, setting: "allow" },
    { tool: REQUEST, setting: "ask" },
  );
  expect(
    await app.callTool(await caller(unnamed), "cli", REQUEST, input),
  ).toMatchObject({ error: { code: "not_allowed" } });
});

test("even an agent allowed to answer approvals cannot approve or deny this request", async () => {
  const delegate = await addAgent(fixture.database, "Reviewer");
  await app.changePermissions(
    OWNER,
    delegate,
    ...[
      "approvals_list_pending",
      "approvals_get_approval",
      "approvals_answer",
    ].map((tool) => ({ tool, setting: "allow" as const })),
  );
  const { request, seen } = await ask();
  const reviewer = await caller(delegate);
  const { approval } = output<{
    approval: { kind: string; previewProblem?: string };
  }>(
    await app.callTool(reviewer, "mcp", "approvals_get_approval", {
      id: request,
    }),
  );
  expect(approval).toMatchObject({
    kind: "access-request",
    previewProblem: expect.stringContaining("Only the owner"),
  });
  expect(approval).not.toHaveProperty("seen");
  expect(approval).not.toHaveProperty("seenToDeny");
  // Even supplying the exact versions that the fixture withheld cannot
  // make an owner-only request eligible for delegated decisions.
  const { approvalToAnswer, describeApproval } = await import(
    "../apps/mcp/inbox/for-agents"
  );
  const item = await approvalToAnswer(OWNER, request);
  if (item?.source !== "call" || !item.seen)
    throw new Error("No pending request.");
  const described = await describeApproval(item);
  for (const decision of ["yes", "no", "always-allow"]) {
    const result = await app.callTool(reviewer, "mcp", "approvals_answer", {
      id: request,
      seen: decision === "no" ? item.seen : described.seen,
      decision,
      confirm: true,
    });
    expect(result).toMatchObject({
      error: {
        code: "not_allowed",
        message: expect.stringContaining("Only the owner"),
      },
    });
  }
  await app.alwaysAllow(OWNER, request, seen);
  expect((await app.readRequest(OWNER, request))?.status).toBe("waiting");
  expect(await current()).toBeUndefined();
});

test("an API grant follows the selected revision only and cannot exceed an Ask cap", async () => {
  const connector = (await app.findTool(OWNER, SEND))?.toolbox;
  if (!connector || !("runsOn" in connector))
    throw new Error("Missing connector.");
  const loaded = await app.loadApi(connector);
  const capped = loaded?.tools.find((tool) => tool.fromApi?.mostIs === "ask");
  const target = loaded?.tools.find(
    (tool) => tool.fromApi && !tool.fromApi.mostIs,
  );
  if (!target?.fromApi || !capped) throw new Error("Missing API test targets.");
  const refused = await call({ ...input, tool: capped.name });
  expect(refused).toMatchObject({ error: { code: "invalid_input" } });
  const { request, seen } = await ask({ ...input, tool: target.name });
  expect(await app.approve(OWNER, request, seen)).toMatchObject({
    status: "done",
    result: { ok: true },
  });
  const { permissions } = await caller();
  expect(permissions.tools.get(target.name)).toBe("allow");
  expect(permissions.toolVersions?.get(target.name)).toBe(target.fromApi.since);
  expect(permissions.groups?.has(target.fromApi.group)).toBeFalsy();
  expect(permissions.tools.has(capped.name)).toBe(false);
});
