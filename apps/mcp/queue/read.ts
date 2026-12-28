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
  // Only identifiers and queue state. Reading Queue never grants task text.
  const tasks = plans
    ?.flatMap((plan) =>
      plan.tasks.map((row) => ({
        task: row.task,
        position: row.queueOrder + 1,
        is:
          row.is !== "in line"
            ? row.is
            : plan.isRepoOff
              ? "repo off"
              : view.isPaused || view.heldPlans.has(plan.id)
                ? "paused"
                : row.waitingForMachine
                  ? "waiting for machine"
                  : row.is,
        ...(row.waitingForModel && { pool: row.waitingForModel.pool }),
      })),
    )
    .sort((a, b) => a.position - b.position);

  return {
    href: "/tasks/settings",
    state: view.isPaused ? "paused" : "running",
    projects: {
      configured: view.settings.projects.length,
      state: plans ? "available" : "unavailable",
      tasksShown: tasks?.length ?? null,
    },
    tasks: tasks ?? null,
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
    "Read task identifiers in dispatch order with positions and wait states, queue status, worker capacity and runs, ordered model pools, and the model routing and usage shown in Queue settings.",
  effect: "read",
  startsOff: true,
  input: z.strictObject({}),
  run: (_, { userId }) => readQueue(userId),
});
