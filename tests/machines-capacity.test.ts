import { expect, test } from "bun:test";
import { fleetCapacity, machineSlots } from "../apps/mcp/machines/capacity";

const ready = {
  busy: 2,
  capacity: 4,
  canStart: true,
  online: true,
  cordoned: false,
  draining: false,
  powerMissing: false,
};

test("only free slots on accepting machines count as places ready", () => {
  const machines = [
    ready,
    { ...ready, capacity: 3, busy: 1, cordoned: true },
    { ...ready, capacity: 2, busy: 0, draining: true },
    { ...ready, capacity: 3, busy: 0, online: false },
    { ...ready, capacity: 3, busy: 0, powerMissing: true },
    { ...ready, capacity: undefined, busy: 0 },
  ];
  const counts = fleetCapacity(machines);
  expect(counts).toEqual({
    total: 15,
    accepting: 4,
    ready: 2,
    allCordoned: false,
  });
  const slots = machines.map(machineSlots);
  expect(
    slots.reduce(
      (sum, { inUse, free, blocked }) => sum + inUse + free + blocked,
      0,
    ),
  ).toBe(counts.total);
  expect(slots.reduce((sum, { free }) => sum + free, 0)).toBe(counts.ready);
});

test("a worker that resumes over capacity adds no slots and leaves no places ready", () => {
  const machine = { ...ready, busy: 5 };
  expect(machineSlots(machine)).toEqual({
    inUse: 4,
    free: 0,
    blocked: 0,
    extra: 1,
    total: 4,
    accepting: true,
  });
  expect(fleetCapacity([machine]).ready).toBe(0);
});

test("the all-cordoned state requires a cordon on every machine with places", () => {
  const cordoned = { ...ready, cordoned: true };
  expect(fleetCapacity([cordoned, { ...ready, capacity: undefined }])).toEqual({
    total: 4,
    accepting: 0,
    ready: 0,
    allCordoned: true,
  });
  expect(
    fleetCapacity([cordoned, { ...ready, online: false }]).allCordoned,
  ).toBe(false);
  expect(fleetCapacity([]).allCordoned).toBe(false);
});
