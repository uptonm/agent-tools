import type { Connector, Service, Tool } from "@agent-tools/internal";
import type { Caller } from "./auth/caller";

/**
 * What an agent may do with one service. `off` is nothing. `read` only looks.
 * `ask` may look, and the owner approves every change. `allow` is everything.
 */
export type Level = "off" | "read" | "ask" | "allow";

/** By service. One that's missing, such as a connector added later, is off. */
export type Levels = ReadonlyMap<Service, Level>;

/** The one place that decides whether a caller may use a tool. */
export function mayCall(
  caller: Caller,
  { service }: Pick<Connector, "service">,
  { effect }: Pick<Tool, "effect">,
): "run" | "ask" | "refuse" {
  if (caller.kind === "machine") return "run";
  const isRead = effect === "read";
  switch (caller.levels.get(service)) {
    case "allow":
      return "run";
    case "ask":
      return isRead ? "run" : "ask";
    case "read":
      return isRead ? "run" : "refuse";
    default:
      return "refuse";
  }
}
