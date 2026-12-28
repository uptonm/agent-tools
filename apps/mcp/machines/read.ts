import { defineTool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { fleetCapacity, machineSlots } from "./capacity";
import { environmentId, machineName } from "./cordon";
import { listOnMachines, type OnMachine, pageOf } from "./on-machines";
import { availability } from "./worker-machines";

const listInput = z.strictObject({});
const getInput = z.strictObject({
  machine: machineName.describe("Exact machine name from machines_list."),
  kind: z.enum(["sign-ins", "worker"]).optional(),
  environment: environmentId
    .optional()
    .describe(
      "T3 Code environment ID from machines_list. Omit for a machine sign-in or a unique name.",
    ),
});

function machineRecord(machine: OnMachine) {
  const { name, environment, places } = machine;
  return {
    name,
    environment: environment ?? null,
    type: places ? "worker" : "sign-ins",
    href: pageOf(name, environment ? { environment } : {}),
    kind: machine.kind,
    signIns: {
      owner: machine.yours.length,
      homeConnection: machine.homeConnection.length,
      unnamed: machine.unnamed.map(({ agentId }) => agentId),
      agents: machine.agents.map(({ id }) => id),
    },
    lastSeenAt: machine.lastSeenAt?.toISOString() ?? null,
    workers: places
      ? {
          status: availability(places),
          primary: places.primary,
          online: places.online,
          slots: machineSlots(places),
          configuredCapacity: places.capacity ?? null,
          occupied: places.busy,
          cordoned: places.cordoned,
          draining: places.draining,
          drainTimedOut: places.timedOut,
          checkpoints: places.checkpoints ?? null,
          activeTasks: places.active,
          waitingTasks: places.waiting,
          checkpointedTasks: places.checkpointed.map(({ task }) => task),
        }
      : null,
  };
}

async function list(userId: string) {
  const { machines } = await listOnMachines(userId);
  return {
    machines: machines.map(machineRecord),
    capacity: fleetCapacity(
      machines.flatMap(({ places }) => (places ? [places] : [])),
    ),
  };
}

async function get(
  userId: string,
  { machine, environment, kind }: z.output<typeof getInput>,
) {
  const { machines } = await listOnMachines(userId);
  const matches = machines.filter(
    ({ name, environment: id }) =>
      name === machine &&
      (!environment || id === environment) &&
      (!kind || (kind === "worker" ? !!id : !id)),
  );
  const [match] = matches;
  if (!match)
    throw new ToolError(
      "not_found",
      "No machine matches that name and environment.",
    );
  if (matches.length > 1)
    throw new ToolError(
      "invalid_input",
      "Several machines share that name. Choose an environment ID from machines_list. Use kind 'sign-ins' for the sign-in group.",
    );
  return { machine: machineRecord(match) };
}

const listTool = defineTool({
  name: "machines_list",
  description:
    "Read the owner's machine sign-ins and worker fleet, available slots, cordon and drain state, and tasks occupying worker slots.",
  effect: "read",
  startsOff: true,
  input: listInput,
  run: (_, { userId }) => list(userId),
});
const getTool = defineTool({
  name: "machines_get",
  description:
    "Read one machine by exact name. Supply its environment ID to select a T3 Code destination when names overlap.",
  effect: "read",
  startsOff: true,
  input: getInput,
  run: (input, { userId }) => get(userId, input),
});
export const machineReads = [listTool, getTool];

export function showsMachineRead(tool: string) {
  return machineReads.some(({ name }) => tool === name);
}

export function machinesAnswer(
  tool: string,
  input: unknown,
  { userId }: { userId: string },
) {
  if (tool === listTool.name) return list(userId);
  if (tool === getTool.name) return get(userId, getInput.parse(input));
  throw new Error("Unknown Machines read.");
}
