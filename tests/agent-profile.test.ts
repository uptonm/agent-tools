import { afterAll, beforeAll, expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  MAX_PICTURE,
  pictureAddress,
  pictureData,
  remotePicture,
} from "../apps/mcp/agent-tools/picture";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { callAs } from "./mcp-caller";

const file =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAD0lEQVQImWMInbkqdOYqAAqFAzFkl0HzAAAAAElFTkSuQmCC";
const pictureUrl = "https://images.example.org/user.png?size=128";
const replacement =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWP4H+DyP8CFAUIBAC8OBk0gNDMdAAAAAElFTkSuQmCC";

let stack: Awaited<ReturnType<typeof startInProcess>>;
let app: Awaited<ReturnType<typeof load>>;
async function load() {
  const { updateProfile } = await import("../apps/mcp/agent-tools/profile");
  const { listAgentProfiles } = await import("../apps/mcp/db/agent-profiles");
  return { updateProfile, listAgentProfiles };
}

beforeAll(async () => {
  stack = await startInProcess();
  app = await load();
}, 60000);
afterAll(() => stack.stop());

async function add(name: string, userId = OWNER) {
  const result = await stack.database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, $3, 'https://original.example/callback', now()) returning id",
    [userId, crypto.randomUUID(), name],
  );
  return result.rows[0].id as string;
}

const context = (agentId: string): ToolContext => ({
  userId: OWNER,
  calledBy: { agentId },
  keys: {
    async read() {
      throw new Error("No connector credentials");
    },
  },
});
const run = (id: string, input: object) =>
  app.updateProfile.run({ confirm: true, ...input }, context(id));

test("profile updates preserve authentication, affect only the caller and retain omitted fields", async () => {
  const first = await add("first");
  const second = await add("second");
  const auth = async () =>
    (await stack.database.query("select * from agents where id = $1", [first]))
      .rows[0];
  const before = await auth();
  expect(app.updateProfile.startsOff).toBe(true);
  expect(app.updateProfile.secretInputs).toContain("pictureUrl");
  expect(app.updateProfile.privateInputs).toContain("file");
  expect(app.updateProfile.privateInputs).toContain("name");
  expect(app.updateProfile.inputSchema.properties?.file).toMatchObject({
    contentEncoding: "base64",
  });
  expect(await run(first, { name: "Reading agent" })).toEqual({
    updated: true,
  });
  await run(first, { file });
  const profiles = await app.listAgentProfiles(OWNER, first);
  const picture = profiles.get(first)?.picture ?? null;
  expect(profiles.get(first)?.displayName).toEqual("Reading agent");
  expect(picture).toStartWith("data:image/webp;base64,");
  await run(first, { name: "Reader" });
  expect((await app.listAgentProfiles(OWNER)).get(first)).toEqual({
    displayName: "Reader",
    picture,
  });
  expect((await app.listAgentProfiles(OWNER, second)).size).toBe(0);
  expect((await app.listAgentProfiles("user_other", first)).size).toBe(0);
  expect(await auth()).toEqual(before);
  await expect(run(second, { name: "READER" })).rejects.toMatchObject({
    code: "invalid_input",
  });
  await expect(run(first, { name: "Second" })).rejects.toMatchObject({
    code: "invalid_input",
  });
  await expect(
    run(first, { name: "Lost", file: btoa("bad") }),
  ).rejects.toMatchObject({ code: "invalid_input" });
  expect((await app.listAgentProfiles(OWNER)).get(first)?.displayName).toBe(
    "Reader",
  );
});

test("MCP gates updates with Off, Ask and Allow, and logs no profile data", async () => {
  const { changePermissions, findAgent } = await import(
    "../apps/mcp/db/agents"
  );
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const id = await add("gate");
  const tool = app.updateProfile.name;
  async function call(input: object) {
    const agent = await findAgent(OWNER, id);
    if (!agent) throw new Error("Fixture agent missing");
    return callTool(agent, "mcp", tool, { ...input, confirm: true });
  }
  const name = "Fixture profile";
  expect(await call({ name })).toMatchObject({
    ok: false,
    error: { code: "not_allowed" },
  });
  await changePermissions(OWNER, id, { tool, setting: "ask" });
  expect(await call({ pictureUrl })).toMatchObject({
    ok: false,
    error: { code: "approval_required" },
  });
  expect((await app.listAgentProfiles(OWNER, id)).size).toBe(0);
  await changePermissions(OWNER, id, { tool, setting: "allow" });
  expect(await call({ name, file })).toMatchObject({ ok: true });
  expect((await app.listAgentProfiles(OWNER, id)).get(id)?.displayName).toBe(
    name,
  );
  const log = await stack.database.query(
    "select input from activity where agent_id = $1",
    [id],
  );
  expect(log.rows.length).toBe(3);
  for (const value of [name, file, pictureUrl])
    expect(JSON.stringify(log.rows)).not.toContain(value);
});

test("old calls, approvals, messages and notification senders use both parts of the current profile", async () => {
  const { AgentPortrait, FromAgent } = await import(
    "../apps/mcp/app/agent-place"
  );
  const { ledgerOf } = await import(
    "../apps/mcp/app/(modules)/activity/ledger"
  );
  const { connectionVersion } = await import(
    "../apps/mcp/approvals/connection-version"
  );
  const { listCalls } = await import("../apps/mcp/db/activity");
  const { agentIdentity, pictureLink } = await import(
    "../apps/mcp/db/agent-profiles"
  );
  const { changePermissions, findAgent } = await import(
    "../apps/mcp/db/agents"
  );
  const { delegatedAnswer, recordDelegation } = await import(
    "../apps/mcp/db/approval-answers"
  );
  const { listRequests, readRequest, saveRequest } = await import(
    "../apps/mcp/db/approvals"
  );
  const {
    finishNotification,
    listNotifications,
    readNotification,
    startNotification,
  } = await import("../apps/mcp/db/notifications");
  const { answer } = await import("../apps/mcp/decisions/decide");
  const { findDecision, listOver, listRecorded } = await import(
    "../apps/mcp/decisions/look"
  );
  const { askOwner, sentBy } = await import("../apps/mcp/messages/send");
  const requester = await add("fixture-sign-in");
  const approver = await add("fixture-reviewer");
  const name = "Earlier profile";
  const updated = "Current profile";
  const returnsTo = "https://original.example/callback";
  await run(requester, { name, file });
  await run(approver, { name: "Earlier reviewer", file });
  const firstPicture = await pictureData(Buffer.from(file, "base64"));
  const nextPicture = await pictureData(Buffer.from(replacement, "base64"));
  const firstUrl = pictureLink(requester, firstPicture);
  const nextUrl = pictureLink(requester, nextPicture);
  expect(nextUrl).not.toBe(firstUrl);
  const sender = { userId: OWNER, agentId: requester };
  const request = await saveRequest({
    ...sender,
    service: "messages",
    tool: "messages_ask_owner",
    input: { text: "Check the fixture alarm.", confirm: true },
    connection: await connectionVersion(OWNER, "messages"),
  });
  if (!request) throw new Error("Missing test request");
  const call = await stack.database.query(
    "insert into activity (user_id, agent_id, tool, duration_ms) values ($1, $2, 'messages_list_sent', 10) returning id",
    [OWNER, requester],
  );
  const callId: string = call.rows[0].id;
  const message = await askOwner(sender, {
    text: "What time should the fixture run?",
    answers: "Now\nLater",
  });
  const notice = await askOwner(sender, { text: "The checks are running." });
  if (!message.id || !notice.id) throw new Error("Missing message records");
  const decision = await findDecision(OWNER, message.id);
  if (!decision || decision.isUnreadable || !decision.seen)
    throw new Error("Missing message decision");
  const receipt = {
    agentId: approver,
    userId: OWNER,
    itemId: message.id,
    activityId: crypto.randomUUID(),
  };
  const exactContext = JSON.stringify({
    askedBy: [{ name, address: returnsTo }],
  });
  await answer(
    OWNER,
    message.id,
    decision.seen,
    { answer: "no", why: "Tomorrow." },
    (transaction) =>
      recordDelegation(transaction, receipt, {
        agentName: "Earlier reviewer",
        agentPlace: returnsTo,
        answer: "Tomorrow.",
        context: exactContext,
      }),
  );
  const notification = { userId: OWNER, id: crypto.randomUUID() };
  // A pre-change log entry can recover its sender from the request ID.
  await startNotification(notification, "approval", {
    title: "Approval: fixture",
    from: name,
    text: "asks to check the fixture.",
    path: `/approvals/${request.id}`,
  });
  await finishNotification(notification, [], []);
  await changePermissions(OWNER, requester, {
    tool: "messages_ask_owner",
    setting: "ask",
  });
  for (const tool of ["approvals_list_pending", "approvals_get_approval"]) {
    await changePermissions(OWNER, approver, { tool, setting: "allow" });
  }
  const reader = await findAgent(OWNER, approver);
  if (!reader) throw new Error("Missing MCP reader");
  const current = { name: updated, returnsTo, picture: nextPicture };
  expect(await readRequest(OWNER, request.id)).toMatchObject({
    agentName: name,
    agentPicture: firstPicture,
  });
  expect(
    (await callAs(reader, "approvals_get_approval", { id: request.id })).text,
  ).toContain(firstUrl ?? "missing");

  await run(requester, { name: updated, file: replacement });
  await run(approver, { name: "Current reviewer", file: replacement });

  expect(await agentIdentity(OWNER, requester)).toEqual(current);
  expect(await agentIdentity("fixture-other-owner", requester)).toBeUndefined();
  const html = renderToStaticMarkup(createElement(FromAgent, current));
  expect(html).toContain(updated);
  expect(html).toContain(nextPicture);
  expect(html).not.toContain(firstPicture);
  expect(
    renderToStaticMarkup(createElement(AgentPortrait, { name: updated })),
  ).not.toContain("<img");
  for (const saved of [
    await readRequest(OWNER, request.id),
    (await listRequests(OWNER, ["waiting"])).find(
      ({ id }) => id === request.id,
    ),
  ]) {
    expect(saved).toMatchObject({
      agentId: requester,
      agentName: updated,
      agentPicture: nextPicture,
    });
  }
  const calls = await listCalls(OWNER, { id: callId });
  expect(calls[0]).toMatchObject({
    agentId: requester,
    agent: updated,
    agentPicture: nextPicture,
  });
  expect((await ledgerOf(calls, new Map(), Date.now()))[0]).toMatchObject({
    actor: requester,
    actorName: updated,
  });
  const decided = (await listOver(OWNER)).find(({ id }) => id === message.id);
  expect(decided).toMatchObject({
    requester: current,
    context: { from: current },
  });
  expect(decided?.title).not.toContain(name);
  expect(await findDecision(OWNER, message.id)).toMatchObject({
    shown: { from: current },
  });
  expect(
    (await listRecorded(OWNER, ["message-update"], 10)).find(
      ({ id }) => id === notice.id,
    ),
  ).toMatchObject({ context: { from: current } });
  expect(await delegatedAnswer(OWNER, receipt.activityId)).toMatchObject({
    agentId: approver,
    agentName: "Current reviewer",
    agentPicture: nextPicture,
    context: exactContext,
  });
  expect(
    (await sentBy(sender)).find(({ id }) => id === message.id),
  ).toMatchObject({
    answeredForOwner: {
      by: "Current reviewer",
      pictureUrl: pictureLink(approver, nextPicture),
    },
  });
  for (const notificationEntry of [
    await readNotification(notification),
    (await listNotifications(OWNER)).find(({ id }) => id === notification.id),
  ]) {
    expect(notificationEntry).toMatchObject({
      from: updated,
      fromPicture: nextPicture,
      sentFrom: name,
    });
  }
  for (const [tool, inputs] of [
    ["approvals_list_pending", {}],
    ["approvals_get_approval", { id: request.id }],
  ] as const) {
    const got = await callAs(reader, tool, inputs);
    expect(got.isError).not.toBe(true);
    expect(got.text).toContain(updated);
    expect(got.text).toContain(nextUrl ?? "missing");
    expect(got.text).not.toContain(firstUrl ?? "missing");
    expect(got.text).not.toContain(name);
  }
}, 30_000);

test("neither a machine nor an unnamed, paused, disconnected, waiting or other owner's agent can write", async () => {
  const id = await add("paused");
  const change = { confirm: true, name: "Changed" };
  for (const calledBy of [undefined, { machineId: id }]) {
    await expect(
      app.updateProfile.run(change, { ...context(id), calledBy }),
    ).rejects.toMatchObject({ code: "not_allowed" });
  }
  for (const blocked of [
    await add("Unnamed"),
    await add("elsewhere", "user_other"),
  ]) {
    await expect(run(blocked, change)).rejects.toMatchObject({
      code: "not_allowed",
    });
  }
  for (const mark of [
    "paused_at = now()",
    "paused_at = null, allowed_at = null",
    "allowed_at = now(), disconnected_at = now()",
  ]) {
    await stack.database.query(`update agents set ${mark} where id = $1`, [id]);
    await expect(run(id, change)).rejects.toMatchObject({
      code: "not_allowed",
    });
  }
});

test("confirmation and preview never fetch a URL or edit a profile", async () => {
  const id = await add("preview");
  const input = { name: "Quiet helper", pictureUrl };
  await expect(app.updateProfile.run(input, context(id))).rejects.toMatchObject(
    { code: "confirmation_required" },
  );
  const summary = await app.updateProfile.describe?.(input, context(id));
  expect(summary?.preview).toContain("Quiet helper");
  expect(summary?.preview).toContain("images.example.org");
  expect(summary?.preview).not.toContain("user.png");
  for (const invalid of [
    {},
    { name: "uNnAmeD" },
    { name: "\u202ereal" },
    { name: "x".repeat(41) },
    { name: "ok", agentId: id },
    { file, pictureUrl },
    { file: "%%%" },
  ]) {
    await expect(run(id, invalid)).rejects.toMatchObject({
      code: "invalid_input",
    });
  }
  expect((await app.listAgentProfiles(OWNER, id)).size).toBe(0);
});

test("the roster still loads against the schema from before profiles", async () => {
  await stack.database.query(
    "alter table agent_profiles rename to future_profiles",
  );
  try {
    expect((await app.listAgentProfiles(OWNER)).size).toBe(0);
  } finally {
    await stack.database.query(
      "alter table future_profiles rename to agent_profiles",
    );
  }
});

test("parallel attempts to take the same name do not race", async () => {
  const first = await add("one");
  const second = await add("two");
  const results = await Promise.allSettled([
    run(first, { name: "Same alias" }),
    run(second, { name: "Same alias" }),
  ]);
  expect(results.map(({ status }) => status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
});

test("only validated, size-limited raster images can be stored", async () => {
  const pixels = Buffer.from(file, "base64");
  for (const bytes of [
    Buffer.from("<svg/>"),
    pixels.subarray(0, 20),
    Buffer.concat([pixels, Buffer.alloc(MAX_PICTURE)]),
  ]) {
    await expect(pictureData(bytes)).rejects.toMatchObject({
      code: "invalid_input",
    });
  }
});

test("image downloads pin the public address and reject any private result without fetching", async () => {
  for (const bad of [
    "http://public.example/a",
    "https://user:pw@public.example/a",
    "https://127.1/a",
    "https://[::1]/a",
    "https://host.internal/a",
    "https://host.example:444/a",
  ]) {
    expect(() => pictureAddress(bad)).toThrow();
  }
  const bytes = Buffer.from(file, "base64");
  const seen: string[] = [];
  const read = async (url: URL, address: string) => {
    seen.push(url.hostname, address);
    return bytes;
  };
  const publicIp = "8.8.8.8";
  for (const ip of [
    "127.0.0.1",
    "172.16.0.1",
    "10.0.0.1",
    "192.168.0.1",
    "169.254.169.254",
    "198.18.0.1",
    "::1",
    "168.63.129.16",
  ]) {
    await expect(
      remotePicture(pictureUrl, async () => [publicIp, ip], read),
    ).rejects.toMatchObject({ code: "upstream" });
  }
  expect(seen).toEqual([]);
  expect(await remotePicture(pictureUrl, async () => [publicIp], read)).toEqual(
    bytes,
  );
  expect(seen).toEqual(["images.example.org", publicIp]);
  await expect(
    remotePicture(
      pictureUrl,
      async () => [publicIp],
      async () => {
        throw new Error(pictureUrl);
      },
    ),
  ).rejects.toThrow(
    /^Could not download a public picture up to 256 KiB. Use a direct HTTPS URL or upload a file\.$/,
  );
});
