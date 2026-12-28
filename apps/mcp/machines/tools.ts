import {
  definePlannedTool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { cordonPlan, drainPlan, environmentId, machineName } from "./cordon";

// Queue workers use a machine's CLI, including before a run is claimed.
// A grant belongs to the proxy's own MCP identity, never a shared CLI login.
async function proxy({ userId, calledBy }: ToolContext) {
  if (!calledBy || !("agentId" in calledBy) || calledBy.onMachine)
    throw new ToolError(
      "not_allowed",
      "Use a separately granted MCP agent or the Machines page.",
    );
  return userId;
}

const setCordon = definePlannedTool(
  {
    name: "machines_set_cordon",
    title: "Set machine cordon",
    description:
      "Cordon a T3 Code worker destination or let it start work again.",
    startsOff: true,
    effect: "destructive",
    careful: "Changes dispatch availability",
    input: z.object({
      machine: machineName.describe("Exact machine name from Machines."),
      environment: environmentId
        .optional()
        .describe(
          "Required for a change. Leave out to find the ID for the exact machine name.",
        ),
      cordoned: z.boolean().describe("True to cordon, false to uncordon."),
    }),
    action: ({ machine, cordoned }) =>
      `${cordoned ? "cordon" : "uncordon"} the machine named ${JSON.stringify(machine)}`,
    plan: ({ machine, cordoned, environment }, userId: string) =>
      cordonPlan(userId, machine, cordoned, environment),
  },
  proxy,
);

const drain = definePlannedTool(
  {
    name: "machines_drain_machine",
    title: "Drain a worker machine",
    description:
      "Cordon a machine, checkpoint running threads and report progress. Repeat to check. Use machines_set_cordon with cordoned false to undrain.",
    startsOff: true,
    effect: "destructive",
    careful: "Pauses running threads",
    input: z.strictObject({ machine: machineName, environment: environmentId }),
    action: ({ machine }) => `drain ${JSON.stringify(machine)}`,
    plan: ({ machine, environment }, userId: string) =>
      drainPlan(userId, machine, environment),
  },
  proxy,
);

// The disk watcher must never be able to release a maintenance cordon or
// interrupt running work. Keep the two proxy tools above MCP-only.
const diskStop = definePlannedTool(
  {
    name: "machines_stop_dispatch",
    title: "Pause new work for low disk space",
    description:
      "Cordon one worker destination until the owner or a proxy releases it. Running tasks continue.",
    startsOff: true,
    effect: "destructive",
    careful: "Stops new work",
    input: z.strictObject({ machine: machineName, environment: environmentId }),
    action: ({ machine, environment }) =>
      `stop new work on ${JSON.stringify(machine)} in environment ${JSON.stringify(environment)}`,
    plan: ({ machine, environment }, userId: string) =>
      cordonPlan(userId, machine, true, environment),
  },
  async ({ userId, calledBy }: ToolContext) => {
    if (!calledBy || !("agentId" in calledBy) || !calledBy.onMachine)
      throw new ToolError("not_allowed", "Use a separately granted CLI agent.");
    return userId;
  },
);

export const machineTools = [setCordon, drain, diskStop] as const;
