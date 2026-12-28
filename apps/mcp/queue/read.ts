import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { availability } from "../machines/worker-machines";
import { overview } from "./overview";
import { modelPools } from "./pools";
import { queueSettingsView } from "./settings-view";

export async function readQueue(userId: string) {
  const view = await overview(userId);
  const { plans, runs } = view;
  const settings = queueSettingsView(view);

  return {
    href: "/tasks/settings",
    state: view.isPaused ? "paused" : "running",
    projects: {
      configured: view.settings.projects.length,
      state: !plans
        ? "unavailable"
        : view.pickupHasMore
          ? "partial"
          : "available",
      tasksShown: plans
        ? plans.reduce((total, plan) => total + plan.tasks.length, 0)
        : null,
    },
    settings: {
      ...settings,
      activePools: modelPools(view.settings),
    },
    workers: {
      state: view.capacityByMachine.length
        ? "reported"
        : "no-capacity-reported",
      total: view.capacityByMachine.length,
      activeRuns: runs.length,
      machines: view.capacityByMachine.map((machine) => ({
        id: machine.id,
        name: machine.name,
        state: availability(machine),
        online: machine.online,
        capacity: machine.capacity,
        busy: machine.busy,
        primary: machine.primary,
        cordoned: machine.cordoned,
        draining: machine.draining,
      })),
      runs: runs.map(({ task, state, isReader, model, since, isQuiet }) => ({
        task,
        state,
        isReader,
        model,
        since: since.toISOString(),
        isQuiet: isQuiet ?? false,
      })),
    },
  };
}

export const queueGet = defineTool({
  name: "queue_get",
  description:
    "Read queue status, worker capacity and runs, ordered model pools, and the model routing and usage shown in Queue settings.",
  effect: "read",
  startsOff: true,
  input: z.strictObject({}),
  run: (_, { userId }) => readQueue(userId),
});
