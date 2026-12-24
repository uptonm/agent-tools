import {
  type Connector,
  type Level,
  type PartId,
  partsOf,
  type Tool,
} from "@agent-tools/internal";
import type { AgentCaller, Caller, MachineCaller } from "./auth/caller";
import { agentsPage } from "./auth/mcp-address";

/** One for each connector, and three for Google. One that's missing, such as a connector added later, is off. */
export type Levels = ReadonlyMap<PartId, Level>;

/** What decides about an agent's calls. */
export type AgentAccess = Pick<AgentCaller, "kind" | "isWaiting" | "levels">;

/** Whether it's an agent that the owner hasn't allowed yet. */
export const isWaiting = (caller: Caller): boolean =>
  caller.kind === "agent" && caller.isWaiting;

/** The one place that decides whether a caller may use a tool. */
export function mayCall(
  caller: MachineCaller | AgentAccess,
  connector: Pick<Connector, "service" | "label" | "access" | "tools">,
  { name, effect, alwaysAsks }: Pick<Tool, "name" | "effect" | "alwaysAsks">,
): "run" | "ask" | "refuse" {
  if (caller.kind === "machine") return "run";
  if (caller.isWaiting) return "refuse";
  const part = partsOf(connector).find(({ tools }) =>
    tools.some((tool) => tool.name === name),
  );
  // Looking never asks. What an agent mustn't see is off.
  const isRead = effect === "read";
  switch (part && caller.levels.get(part.id)) {
    case "allow":
      return isRead || !alwaysAsks ? "run" : "ask";
    case "ask":
      return isRead ? "run" : "ask";
    case "read":
      return isRead ? "run" : "refuse";
    default:
      return "refuse";
  }
}

/** What to tell an agent that may not use `what`, and where its owner can change that. */
export const refusalFor = (caller: Caller, what: string): string =>
  isWaiting(caller)
    ? `The owner hasn't allowed this agent yet, so it can't use any tool. They can do that at ${agentsPage()}. Then try again.`
    : `The owner doesn't let this agent use ${what}. They can change that at ${agentsPage()}.`;
