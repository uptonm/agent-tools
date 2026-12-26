import { definePlannedTool } from "@agent-tools/internal";
import { z } from "zod";
import { cordonPlan, drainPlan, environmentId, machineName } from "./cordon";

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
  async ({ userId }) => userId,
);

const drain = definePlannedTool(
  {
    name: "machines_drain_machine",
    title: "Drain a worker machine",
    description:
      "Cordon one machine, checkpoint its running queue workers and leave it cordoned.",
    startsOff: true,
    effect: "destructive",
    careful: "Pauses running workers",
    input: z.strictObject({ machine: machineName, environment: environmentId }),
    action: ({ machine }) => `drain ${JSON.stringify(machine)}`,
    plan: ({ machine, environment }, userId: string) =>
      drainPlan(userId, machine, environment),
  },
  async ({ userId }) => userId,
);

export const machineTools = [setCordon, drain] as const;
