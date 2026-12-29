import type { Connector, Tool } from "@agent-tools/internal";
import { cache } from "react";
import { hasApiSetting, loadApi } from "../access/api-catalog";
import { mayCall } from "../access/may-call";
import { countCallsToday, listLastCalls } from "../db/activity";
import {
  type AgentIdentity,
  listAgentProfiles,
  profileName,
} from "../db/agent-profiles";
import { listAgents } from "../db/agents";

export interface ConnectorAgent extends AgentIdentity {
  id: string;
}

export const prefixOf = ({ service }: Connector) =>
  `${service.replaceAll("-", "_")}_`;

/** Both sections of connector detail use the same owner-scoped render snapshot. */
export const connectorAgents = cache(async (userId: string) =>
  Promise.all([
    listAgents(userId, "connected"),
    listAgentProfiles(userId, undefined, "connected"),
  ]),
);

export const readUsage = cache(async (userId: string) => {
  const [[agents, profiles], lastCalls, today] = await Promise.all([
    connectorAgents(userId),
    listLastCalls(userId),
    countCallsToday(userId),
  ]);
  const callers = agents.map(({ id, name, returnsTo, permissions }) => ({
    agent: {
      id,
      name: profileName(name, profiles.get(id)),
      returnsTo,
      picture: profiles.get(id)?.picture,
    },
    access: { kind: "agent" as const, isWaiting: false, permissions },
  }));
  const counts = new Map<string, number>();
  for (const { tool, calls } of today) counts.set(tool, calls);
  return cache(async (connector: Connector) => {
    const api = await loadApi(connector)?.catch(() => undefined);
    const whoCanUse = (tools: readonly Tool[], toolbox: Connector) =>
      callers.filter(({ access }) =>
        tools.some((tool) => mayCall(access, toolbox, tool) !== "refuse"),
      );
    const handmade = whoCanUse(connector.tools, connector);
    const apiAgents = callers.filter(({ access }) =>
      hasApiSetting(connector.service, access.permissions),
    );
    const enabledApiTools = new Set<string>();
    const names = new Map(connector.tools.map((tool) => [tool.name, tool]));
    const withAccess = new Map(handmade.map(({ agent }) => [agent.id, agent]));
    for (const tool of api?.tools ?? []) {
      names.set(tool.name, tool);
      for (const { agent, access } of apiAgents) {
        if (api && mayCall(access, api.toolbox, tool) !== "refuse") {
          enabledApiTools.add(tool.name);
          withAccess.set(agent.id, agent);
        }
      }
    }
    const blockedFor = (
      agent: ConnectorAgent,
      blocked: ReadonlySet<string>,
    ) => {
      const caller = callers.find(({ agent: each }) => each.id === agent.id);
      if (!caller) return [];
      return [...blocked].filter((name) => {
        const tool = names.get(name);
        return (
          tool &&
          mayCall(
            caller.access,
            tool.fromApi && api ? api.toolbox : connector,
            tool,
          ) !== "refuse"
        );
      });
    };
    return {
      agents: [...withAccess.values()],
      enabledApiTools,
      names,
      callsToday: [...names.keys()].reduce(
        (total, name) => total + (counts.get(name) ?? 0),
        0,
      ),
      lastUsedAt: lastCalls.find(({ tool }) => names.has(tool))?.lastAt,
      blockedFor,
      affectedBy(blocked: ReadonlySet<string>) {
        return [...withAccess.values()].filter(
          (agent) => blockedFor(agent, blocked).length > 0,
        );
      },
    };
  });
});

export type Usage = Awaited<ReturnType<Awaited<ReturnType<typeof readUsage>>>>;
