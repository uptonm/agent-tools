import { expect, mock, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import type { ToolContext } from "@agent-tools/internal";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { mayCall } from "../apps/mcp/access/may-call";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { listTools } from "../apps/mcp/agent-tools/catalog";
import { isOwn, toolboxes } from "../apps/mcp/toolboxes";

const owner = "fixture-owner";
const agent = "fixture-agent";
const context: ToolContext = {
  userId: owner,
  calledBy: { agentId: agent },
  keys: {
    async read() {
      throw new Error("Never read credentials.");
    },
  },
};

async function apiOf(service: string) {
  const connector = connectors.find((one) => one.service === service);
  const loaded = connector && (await loadApi(connector));
  if (!loaded) throw new Error("Missing API.");
  return loaded;
}
const github = await apiOf("github");
const capped = github.tools.find((tool) => tool.fromApi?.mostIs);
const missing = (await apiOf("google")).tools.find(
  (tool) => tool.apiDetails?.missing.length,
);
if (!capped?.fromApi || !missing?.fromApi)
  throw new Error("Missing API test cases.");

const permissions = change(
  NOTHING,
  { tool: listTools.name, setting: "allow" },
  { part: "google/gmail", column: "reads", setting: "allow" },
  { part: "google/calendar", column: "reads", setting: "ask" },
  { part: "github", column: "writes", setting: "allow" },
  { tool: "github_create_issue", setting: "off" },
  { part: "linear", column: "reads", setting: "allow" },
  { tool: "graphite_list_children", setting: "allow" },
  {
    group: capped.fromApi.group,
    setting: { reads: "allow", writes: "allow", upTo: capped.fromApi.since },
  },
  { tool: missing.name, setting: "allow", since: missing.fromApi.since },
);
const agents = await import("../apps/mcp/db/agents");
await mock.module("../apps/mcp/db/agents", () => ({
  ...agents,
  async findAgent(userId: string, agentId: string) {
    if (
      userId !== owner ||
      ![agent, "paused", "waiting", "different"].includes(agentId)
    )
      return;
    return {
      userId,
      agentId,
      kind: "agent",
      isWaiting: agentId === "waiting",
      isPaused: agentId === "paused",
      toolList: "all",
      permissions:
        agentId === agent
          ? permissions
          : change(NOTHING, { tool: listTools.name, setting: "allow" }),
    };
  },
}));
const connected = await import("../apps/mcp/calls/connected");
await mock.module("../apps/mcp/calls/connected", () => ({
  ...connected,
  async connectedConnectors(userId: string) {
    expect(userId).toBe(owner);
    return connectors.filter(({ service }) =>
      ["google", "github"].includes(service),
    );
  },
}));

const personal = await import("../apps/mcp/db/github-personal");
await mock.module("../apps/mcp/db/github-personal", () => ({
  ...personal,
  async personalMetadata(userId: string) {
    expect(userId).toBe(owner);
    return undefined;
  },
}));

interface Page {
  total: number;
  nextCursor?: string;
  services?: Array<{ service: string; count: number }>;
  groups: Array<{
    service: string;
    label: string;
    connection: string;
    tools: Array<{
      name: string;
      access: string;
      status: string;
      effect: string;
    }>;
  }>;
}

const page = (query: object, as = context) =>
  listTools.run(query, as) as Promise<Page>;

test("all permissioned tools appear once, grouped and reachable across cursor boundaries", async () => {
  const names: string[] = [];
  for (const box of toolboxes) {
    names.push(
      ...box.tools.filter((tool) => !tool.fromApi).map(({ name }) => name),
    );
    if (!isOwn(box))
      names.push(
        ...((await loadApi(box))?.tools.map(({ name }) => name) ?? []),
      );
  }
  const seen: string[] = [];
  let result = await page({ limit: 200 });
  expect(result.total).toBe(names.length);
  expect(result.services?.map(({ service }) => service)).toEqual(
    toolboxes.map(({ service }) => service),
  );
  expect(result.services?.reduce((sum, one) => sum + one.count, 0)).toBe(
    names.length,
  );
  for (;;) {
    const tools = result.groups.flatMap((one) => one.tools);
    expect(tools.length).toBeLessThanOrEqual(200);
    seen.push(...tools.map(({ name }) => name));
    if (!result.nextCursor) break;
    expect(seen.length).toBeLessThan(names.length);
    expect(seen.at(-1)).toBe(result.nextCursor);
    result = await page({ cursor: result.nextCursor, limit: 200 });
  }
  expect(seen).toEqual(names);
  expect(new Set(seen).size).toBe(names.length);
  expect(seen).toContain(listTools.name);
  expect(seen).toContain("self_update_profile");
});

test("the catalog needs its own grant and never grants the profile tool", async () => {
  const self = toolboxes.find((box) => box.service === "self");
  if (!self) throw new Error("Missing self service.");
  const caller = { kind: "agent", isWaiting: false, permissions } as const;
  expect(
    mayCall(
      {
        ...caller,
        permissions: change(NOTHING, {
          part: "self",
          column: "reads",
          setting: "allow",
        }),
      },
      self,
      listTools,
    ),
  ).toBe("refuse");
  expect(
    mayCall(
      {
        ...caller,
        permissions: change(NOTHING, { tool: listTools.name, setting: "ask" }),
      },
      self,
      listTools,
    ),
  ).toBe("ask");
  expect(mayCall(caller, self, listTools)).toBe("run");
  expect(
    mayCall(
      { kind: "machine", userId: owner, machineId: "machine" },
      self,
      listTools,
    ),
  ).toBe("refuse");
  expect((await page({ service: "self" })).groups[0]?.tools).toEqual([
    {
      name: "self_list_tools",
      effect: "read",
      access: "allow",
      status: "allowed",
    },
    {
      name: "self_update_profile",
      effect: "destructive",
      access: "off",
      status: "disabled",
    },
    {
      name: "self_request_tool_access",
      effect: "destructive",
      access: "off",
      status: "disabled",
    },
  ]);
});

test("access uses the caller's Google part, own override, generated version and Ask cap", async () => {
  const result = await page({ service: "google", limit: 200 });
  expect(result.groups).toHaveLength(1);
  const google = result.groups[0];
  expect(google?.connection).toBe("connected");
  const byName = (name: string) =>
    google?.tools.find((tool) => tool.name === name);
  expect(byName("google_gmail_list_messages")).toMatchObject({
    access: "allow",
    status: "allowed",
  });
  expect(byName("google_calendar_get_agenda")).toMatchObject({
    access: "ask",
    status: "approval_required",
  });
  expect(byName("google_drive_list_files")).toMatchObject({
    access: "off",
    status: "disabled",
  });
  expect(byName(missing.name)).toMatchObject({
    access: "allow",
    status: "insufficient_permissions",
  });
  expect(
    (await page({ tool: "github_create_issue" })).groups[0]?.tools[0],
  ).toMatchObject({ access: "off", status: "disabled" });
  expect((await page({ tool: capped.name })).groups[0]?.tools[0]).toMatchObject(
    { access: "ask", status: "approval_required" },
  );
  const other = await page(
    { tool: "google_gmail_list_messages" },
    { ...context, calledBy: { agentId: "different", onMachine: true } },
  );
  expect(other.groups[0]?.tools[0]).toMatchObject({
    access: "off",
    status: "disabled",
  });
});

test("connection state and CLI limits are separate from permission, with no private fields", async () => {
  const result = await page({ tool: "linear_get_summary" });
  expect(result.total).toBe(1);
  expect(result.groups).toEqual([
    {
      service: "linear",
      label: "Linear",
      connection: "unavailable",
      tools: [
        {
          name: "linear_get_summary",
          effect: "read",
          access: "allow",
          status: "connection_unavailable",
        },
      ],
    },
  ]);
  const local = await page({ tool: "graphite_list_children" });
  expect(local.groups[0]).toMatchObject({
    connection: "cli_only",
    tools: [{ access: "allow", status: "cli_only" }],
  });
  expect(JSON.stringify(result)).not.toContain(owner);
  expect(JSON.stringify(result)).not.toContain(agent);
});

test("only the active calling agent and matching owner can use it, with strict paging inputs", async () => {
  expect(listTools.startsOff).toBe(true);
  for (const calledBy of [
    undefined,
    { machineId: "machine" },
    { agentId: "waiting" },
    { agentId: "paused" },
    { agentId: "gone" },
  ]) {
    await expect(page({}, { ...context, calledBy })).rejects.toMatchObject({
      code: "not_allowed",
    });
  }
  await expect(
    page({}, { ...context, userId: "another" }),
  ).rejects.toMatchObject({ code: "not_allowed" });
  for (const input of [
    { agentId: agent },
    { userId: owner },
    { limit: 0 },
    { limit: 201 },
    { service: "google", cursor: "linear_get_summary" },
  ]) {
    await expect(page(input)).rejects.toMatchObject({ code: "invalid_input" });
  }
});
