import type { WorkerPlaces } from "./worker-machines";

type Places = Pick<
  WorkerPlaces,
  | "busy"
  | "capacity"
  | "cordoned"
  | "draining"
  | "online"
  | "canStart"
  | "powerMissing"
>;

export function machineSlots(machine: Places) {
  const total = machine.capacity ?? 0;
  const inUse = Math.min(total, machine.busy);
  const accepting =
    total > 0 &&
    !machine.cordoned &&
    !machine.draining &&
    machine.online &&
    machine.canStart &&
    !machine.powerMissing;
  return {
    total,
    inUse,
    accepting,
    free: accepting ? total - inUse : 0,
    blocked: accepting ? 0 : total - inUse,
    extra: machine.busy - inUse,
  };
}

export function fleetCapacity(machines: readonly Places[]) {
  let total = 0;
  let accepting = 0;
  let ready = 0;
  let cordoned = 0;
  for (const machine of machines) {
    const slots = machineSlots(machine);
    total += slots.total;
    if (machine.cordoned) cordoned += slots.total;
    if (slots.accepting) accepting += slots.total;
    ready += slots.free;
  }
  return {
    total,
    accepting,
    ready,
    allCordoned: total > 0 && total === cordoned,
  };
}
