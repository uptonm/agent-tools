import { defineTool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { availability } from "../machines/worker-machines";
import { overview } from "./overview";
import { modelPools } from "./pools";
import { queueSettingsView } from "./settings-view";

const lookup = z.strictObject({
  task: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Exact Linear identifier for a single dispatch slot."),
});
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
        approved: row.isApproved,
        after: row.after,
        runs: runs
          .filter((run) => run.issueId === row.issueId)
          .map(({ state, machine, model, isReader, since }) => ({
            state,
            machine,
            model,
            isReader,
            since: since.toISOString(),
          })),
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
    counts: tasks
      ? {
          total: tasks.length,
          byState: Object.fromEntries(
            Object.entries(Object.groupBy(tasks, (row) => row.is)).map(
              ([key, rows]) => [key, rows?.length ?? 0],
            ),
          ),
        }
      : null,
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
      runs: runs.map(
        ({ task, state, machine, isReader, model, since, isQuiet }) => ({
          task,
          state,
          machine,
          isReader,
          model,
          since: since.toISOString(),
          isQuiet: isQuiet ?? false,
        }),
      ),
    },
  };
}

export async function queueAnswer(userId: string, input: unknown) {
  const { task } = lookup.parse(input);
  const queue = await readQueue(userId);
  const { tasks } = queue;
  if (task) {
    if (!tasks) throw new ToolError("upstream", "Queue unavailable.");
    const matches = tasks.filter((row) => row.task === task);
    if (matches.length !== 1)
      throw new ToolError("not_found", "No unique queue entry for that task.");
    return matches[0];
  }
  return queue;
}

export const queueGet = defineTool({
  name: "queue_get",
  description:
    "Read task identifiers in dispatch order with positions and wait states, queue status, worker capacity and runs, ordered model pools, and the model routing and usage shown in Queue settings.",
  effect: "read",
  startsOff: true,
  input: lookup,
  run: (input, { userId }) => queueAnswer(userId, input),
});

export const queueList = defineTool({
  name: "queue_list",
  description:
    "List the flat dispatch queue with one-based positions, approval, blockers, waiting states, worker machines, models and counts.",
  effect: "read",
  startsOff: true,
  input: z.strictObject({}),
  run: (_, { userId }) => readQueue(userId),
});
