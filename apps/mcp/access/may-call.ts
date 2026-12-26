import {
  columnOf,
  partsOf,
  type Setting,
  type Tool,
} from "@agent-tools/internal";
import type { AgentCaller, Caller, MachineCaller } from "../auth/caller";
import { agentPage, agentsPage } from "../auth/mcp-address";
import type { Toolbox } from "../toolboxes";
import { mayMachineCall } from "./machine-tools";
import { settingOf } from "./permissions";

/** What decides about an agent's calls. */
export type AgentAccess = Pick<
  AgentCaller,
  "kind" | "isWaiting" | "permissions"
>;

const VERDICTS = {
  off: "refuse",
  ask: "ask",
  allow: "run",
} as const satisfies Record<Setting, string>;

/** Whether an agent is waiting to be allowed or is paused. */
export const isStopped = (caller: Caller): boolean =>
  caller.kind === "agent" && (caller.isWaiting || caller.isPaused);

/** A saved worker call can survive an individual pause. The queue still checks its run before starting it. */
export const pausesRequest = (
  caller: AgentCaller,
  workerRunId?: string | null,
) =>
  caller.isPaused &&
  (!workerRunId ||
    !caller.isIndividuallyPaused ||
    caller.isGloballyPaused === true);

const partWith = (toolbox: Toolbox, name: string) =>
  partsOf(toolbox).find(({ tools }) =>
    tools.some((tool) => tool.name === name),
  );

/**
 * The one place that decides whether a caller may use a tool: by the tool's own
 * setting for this agent, otherwise by its column's. It says nothing about a
 * pause, because what an agent asked for has to outlast that: see `isStopped`.
 */
export function mayCall(
  caller: MachineCaller | AgentAccess,
  toolbox: Toolbox,
  tool: Pick<Tool, "name" | "effect" | "fromApi" | "startsOff">,
): (typeof VERDICTS)[Setting] {
  if (caller.kind === "machine") return mayMachineCall(tool) ? "run" : "refuse";
  if (
    caller.isWaiting ||
    (tool.fromApi && !tool.fromApi.group.startsWith(`${toolbox.service}/`))
  )
    return "refuse";
  const part = tool.fromApi ? undefined : partWith(toolbox, tool.name);
  if (!tool.fromApi && !part) return "refuse";
  return VERDICTS[
    settingOf(caller.permissions, part?.id, columnOf(tool), tool)
  ];
}

/**
 * Whether a caller may hear what a tool found out on the way, such as what is
 * there now. A write tells an agent nothing that it can't read by itself, so
 * all the reads next to it have to be on Allow.
 */
export function mayHear(
  caller: MachineCaller | AgentAccess,
  toolbox: Toolbox,
  { name, effect, fromApi }: Pick<Tool, "name" | "effect" | "fromApi">,
): boolean {
  if (effect === "read") return true;
  const reads = (
    fromApi ? toolbox.tools : (partWith(toolbox, name)?.tools ?? [])
  ).filter((tool) => !tool.fromApi && tool.effect === "read");
  const apiReads =
    fromApi &&
    toolbox.apiTools?.filter(
      (tool) => tool.effect === "read" && tool.fromApi?.group === fromApi.group,
    );
  if (fromApi && (!apiReads || reads.length + apiReads.length === 0))
    return false;
  return (
    reads.every((read) => {
      const part = partWith(toolbox, read.name);
      const newWithColumnOn =
        caller.kind === "agent" &&
        read.startsOff &&
        !caller.permissions.tools.has(read.name) &&
        part &&
        caller.permissions.columns.get(part.id)?.reads === "allow";
      return newWithColumnOn || mayCall(caller, toolbox, read) === "run";
    }) &&
    (!apiReads ||
      apiReads.every((read) => mayCall(caller, toolbox, read) === "run"))
  );
}

/** What every agent hears while the owner has paused them. */
export const PAUSED =
  "The owner paused all agents, so you can't use any tool now. Nothing was changed. Don't try again until they tell you to go on.";

const INDIVIDUALLY_PAUSED =
  "The owner paused you, so you can't use any tool now. Nothing was changed. Don't retry until the owner resumes you.";

/**
 * The same for the sign-in that was the owner's own on a machine, and counts
 * as "Unnamed". The owner may sit there themselves, so it says whose call this
 * is and names the page where they change it. Nothing gets past what's off,
 * and nothing that a call says makes it the owner's.
 */
function refusalForUnnamed(
  caller: Caller & { kind: "agent" },
  machine: string,
  what: string,
): string {
  const whose = `The sign-in on ${machine} counts as Unnamed, not as its owner.`;
  if (caller.isIndividuallyPaused) {
    return `${whose} The owner paused Unnamed on this machine, so it can't use any tool now. Nothing was changed. Don't retry until the owner resumes it at ${agentsPage()}.`;
  }
  return isStopped(caller)
    ? `${whose} All agents are paused, so it can't use any tool now. Nothing was changed. The owner resumes them at ${agentsPage()}.`
    : `${whose} Unnamed may not use ${what} there. The owner can change that at ${agentPage(caller.agentId)}.`;
}

/** What to tell an agent that may not use `what`, and where its owner can change that. */
export function refusalFor(caller: Caller, what: string): string {
  if (caller.kind === "agent" && caller.isWaiting) {
    return `The owner hasn't allowed this agent yet, so it can't use any tool. They can do that at ${agentsPage()}. Then try again.`;
  }
  if (caller.kind === "agent" && caller.machine?.isUnnamed) {
    return refusalForUnnamed(caller, caller.machine.name, what);
  }
  if (caller.kind === "agent" && caller.isIndividuallyPaused) {
    return INDIVIDUALLY_PAUSED;
  }
  return isStopped(caller)
    ? PAUSED
    : `The owner doesn't let this agent use ${what}. They can change that at ${agentsPage()}.`;
}
