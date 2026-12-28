import { defineTool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { connectedConnectors } from "../calls/connected";
import { notificationsCredential } from "../calls/github-credentials";
import { listAgentProfiles, profileName } from "../db/agent-profiles";
import { isCliClient, listAgents } from "../db/agents";
import { readPause, readSignInPause } from "../db/pause";
import { activeWorkers } from "../db/queue";
import { isOwn } from "../toolboxes";
import { catalogEntry, inventory } from "./catalog";

const listInput = z.strictObject({});
const getInput = z.strictObject({
  id: z.uuid().describe("Exact agent ID from agents_list."),
  tool: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe("Explain access to this exact tool."),
});

async function roster(userId: string) {
  const [agents, profiles, combined, signIns, workers] = await Promise.all([
    listAgents(userId),
    listAgentProfiles(userId),
    readPause(userId),
    readSignInPause(userId),
    activeWorkers(userId),
  ]);
  return { agents, profiles, combined, signIns, workers };
}

type Roster = Awaited<ReturnType<typeof roster>>;
type Agent = Roster["agents"][number];

function originOf(address: string) {
  const url = URL.parse(address);
  return url && (url.protocol === "http:" || url.protocol === "https:")
    ? url.origin
    : null;
}

function identity(
  agent: Agent,
  { profiles, combined, signIns, workers }: Roster,
) {
  const state = agent.disconnectedAt
    ? "disconnected"
    : !agent.allowedAt
      ? "waiting"
      : agent.pausedAt || combined || signIns
        ? "paused"
        : "active";
  return {
    id: agent.id,
    name: profileName(agent.name, profiles.get(agent.id)),
    signInName: agent.name,
    origin: originOf(agent.returnsTo),
    signIn: isCliClient(agent.clientId) ? "cli" : "mcp",
    state,
    individualPause: agent.pausedAt !== null,
    href: `/agents/${agent.id}`,
    tasks: workers
      .filter(({ agentId }) => agentId === agent.id)
      .map(({ task, state, reviewer }) => ({ task, state, reviewer })),
  };
}

async function listAgentsForOwner(userId: string) {
  const data = await roster(userId);
  return {
    agents: data.agents.map((agent) => identity(agent, data)),
    workers: data.workers,
    pauses: { signIns: !!data.signIns, combined: !!data.combined },
  };
}

async function getAgent(
  userId: string,
  { id, tool }: z.output<typeof getInput>,
) {
  const data = await roster(userId);
  const row = data.agents.find((agent) => agent.id === id);
  if (!row) throw new ToolError("not_found", "No agent with that ID.");
  const agent = identity(row, data);
  const [items, connected, personal] = await Promise.all([
    inventory({ tool }),
    tool ? connectedConnectors(userId) : [],
    tool?.startsWith("github_") ? notificationsCredential(userId) : undefined,
  ]);
  const caller = {
    kind: "agent" as const,
    isWaiting: agent.state === "waiting" || agent.state === "disconnected",
    permissions: row.permissions,
  };
  const matching = items.filter(({ tools }) => tools.length > 0);
  if (tool) {
    const found = matching[0];
    const definition = found?.tools[0];
    if (!found || !definition)
      throw new ToolError("not_found", "No tool with that exact name.");
    const { box } = found;
    const unavailable =
      !isOwn(box) && !connected.some(({ service }) => service === box.service);
    return {
      agent,
      pauses: { signIns: !!data.signIns, combined: !!data.combined },
      tool: {
        ...catalogEntry(caller, box, definition, unavailable, personal),
        service: box.service,
        signInBlock: agent.state === "active" ? null : agent.state,
        ...(isOwn(box)
          ? {}
          : {
              connectorStatus:
                "Use connectors_get with this service ID for live health, grants and resource switches.",
            }),
      },
    };
  }
  const access = matching.map(({ box, tools }) => {
    const counts = { off: 0, ask: 0, allow: 0 };
    for (const tool of tools)
      counts[catalogEntry(caller, box, tool, false).access]++;
    return { service: box.service, label: box.label, ...counts };
  });
  return {
    agent,
    pauses: { signIns: !!data.signIns, combined: !!data.combined },
    access,
  };
}

const list = defineTool({
  name: "agents_list",
  description:
    "Read the owner's agent sign-ins, pause states and active queue workers. Worker entries show the assigned agent when the run has a named sign-in.",
  effect: "read",
  startsOff: true,
  input: listInput,
  run: (_, { userId }) => listAgentsForOwner(userId),
});
const get = defineTool({
  name: "agents_get",
  description:
    "Read an agent by ID and summarize its effective Off, Ask and Allow settings. Supply an exact tool name to explain access for that tool, including sign-in blocks and saved connection state. Use connectors_get to check live provider grants and resources.",
  effect: "read",
  startsOff: true,
  input: getInput,
  run: (input, { userId }) => getAgent(userId, input),
});
export const agentTools = [list, get];

export function agentsAnswer(
  tool: string,
  input: unknown,
  { userId }: { userId: string },
) {
  if (tool === list.name) return listAgentsForOwner(userId);
  if (tool === get.name) return getAgent(userId, getInput.parse(input));
  throw new Error("Unknown Agents read.");
}
