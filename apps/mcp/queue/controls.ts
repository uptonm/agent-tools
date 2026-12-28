import { randomUUID } from "node:crypto";
import { defineTool, type ToolContext, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { changeRun, type Run, readSettings } from "../db/queue";
import { workersOf } from "../workers";
import { refuseOff } from "./github";
import { commentIssue } from "./linear";
import { lookSoon } from "./look";
import { set } from "./overview";
import { DEFAULT_POOLS, POOL_NAMES } from "./pools";
import { isHeld, steerWorker } from "./runs";
import { proxyTaskDetail, startNow } from "./task-detail";
import { stamp } from "./text";
import { DISPATCH } from "./tool-names";

function proxy(caller: ToolContext["calledBy"]) {
  if (!caller || !("agentId" in caller) || caller.onMachine)
    throw new ToolError(
      "not_allowed",
      "Only a proxy agent signed in outside the worker CLI can control the queue.",
    );
  return caller.agentId;
}

const id = z.string().trim().min(1).max(200);
const task = id.describe(
  "The exact Linear identifier or ID in a picked project.",
);
const lookup = z.strictObject({ task });
const snapshot = z
  .string()
  .length(43)
  .describe("Copy the matching snapshot from tasks_get_dispatch.");
const changed = () =>
  new ToolError(
    "invalid_input",
    "Read tasks_get_dispatch again. This action is unavailable or has changed.",
  );

async function detail(userId: string, task: string) {
  const issue = await commentIssue(userId, task);
  const found = await proxyTaskDetail(userId, issue.id);
  if (!found?.plan || found.task.id !== issue.id) throw changed();
  return { ...found, plan: found.plan };
}

// The run ID is a worker credential. Give the proxy a comparison value only.
const runSnapshot = (run: Run) =>
  stamp(
    "control",
    run.id,
    run.state,
    run.workerRun,
    run.workerTurn,
    run.heardAt,
    run.runPausedAt,
    run.afterCheckpoint,
    run.checkpointAskedAt,
    run.checkpointedAt,
    run.resumedAt,
  );

async function inspect(userId: string, key: string) {
  const { task, plan, action, approved, kind, open } = await detail(
    userId,
    key,
  );
  return {
    task: task.identifier,
    title: task.title,
    description: task.description,
    project: plan.name,
    repo: plan.repo,
    labels: task.labels.map((label) => label.name),
    kind,
    approved,
    ...(kind !== "Epic" &&
      action && {
        dispatch: {
          action: action.label,
          snapshot: action.snapshot,
          routing: action.entries[0]?.labels,
        },
      }),
    ...(open && {
      run: {
        state: open.state,
        paused: !!open.runPausedAt,
        afterCheckpoint: open.afterCheckpoint,
        snapshot: runSnapshot(open),
      },
    }),
  };
}

export function dispatchAnswer(
  _tool: string,
  input: unknown,
  about: { userId: string; agentId: string | undefined; onMachine?: true },
) {
  proxy(
    about.agentId
      ? { agentId: about.agentId, ...(about.onMachine && { onMachine: true }) }
      : undefined,
  );
  return inspect(about.userId, lookup.parse(input).task);
}

const getDispatch = defineTool({
  name: DISPATCH,
  startsOff: true,
  effect: "read",
  description:
    "For a proxy. Read a picked task's exact Linear text, even before approval, and snapshots for dispatch or control of its current run.",
  input: lookup,
  async run({ task }, { userId, calledBy }) {
    proxy(calledBy);
    return inspect(userId, task);
  },
});

function dispatch(
  name: "tasks_build_now" | "tasks_spike_now" | "tasks_research_now",
  kind: "Task" | "Idea" | "Spike",
) {
  const action =
    kind === "Task"
      ? "approve this exact task on the owner's behalf and prioritize its build"
      : `approve and prioritize research only on this ${kind.toLowerCase()}`;
  return defineTool({
    name,
    startsOff: true,
    effect: "destructive",
    careful: kind === "Task" ? "Approves and builds" : "Starts research",
    title:
      kind === "Task"
        ? "Build now and approve unapproved work"
        : kind === "Idea"
          ? "Spike now"
          : "Research now",
    description: `Only on the owner's explicit instruction, ${action}. Read tasks_get_dispatch first. Needs confirm: true.`,
    input: z.strictObject({ task, snapshot }),
    action: ({ task }) => `${action} (${task})`,
    async preview({ task, snapshot }, { userId, calledBy }) {
      proxy(calledBy);
      const seen = await inspect(userId, task);
      if (seen.kind !== kind || seen.dispatch?.snapshot !== snapshot)
        throw changed();
      return JSON.stringify(seen, null, 2);
    },
    async run({ task, snapshot }, { userId, calledBy }) {
      proxy(calledBy);
      const issue = await commentIssue(userId, task);
      await startNow(userId, issue.id, snapshot, kind);
      return "Approved and prioritized. Queue checks still apply.";
    },
  });
}

async function current(context: ToolContext, key: string, snapshot: string) {
  proxy(context.calledBy);
  const { open, plan } = await detail(context.userId, key);
  if (
    !open?.workerRun ||
    runSnapshot(open) !== snapshot ||
    open.plan !== plan.id
  )
    throw changed();
  await refuseOff(context.userId, plan.repo);
  if (await isHeld(context.userId, plan.id)) throw changed();
  return { ...open, workerRun: open.workerRun };
}

const hold = (pause: boolean) =>
  defineTool({
    name: pause ? "tasks_pause_run" : "tasks_resume_run",
    startsOff: true,
    effect: "destructive",
    careful: pause ? "Pauses a worker" : "Resumes a worker",
    description: pause
      ? "Request a checkpoint and hold this worker after it saves and stops. Needs confirm: true."
      : "Release a run pause. The same worker resumes after checkpoint and ordinary capacity and queue checks. Needs confirm: true.",
    input: z.strictObject({ task, snapshot }),
    action: ({ task }) =>
      pause
        ? `request a checkpoint and pause the run of ${task}`
        : `release the run pause on ${task}`,
    async run({ task, snapshot }, context) {
      const run = await current(context, task, snapshot);
      if (
        pause
          ? run.state !== "works" ||
            run.runPausedAt ||
            run.checkpointAskedAt ||
            run.resumedAt ||
            !workersOf(run.userId).steer
          : run.afterCheckpoint ||
            !run.runPausedAt ||
            !["works", "checkpoint"].includes(run.state)
      )
        throw changed();
      if (
        !(await changeRun(
          run,
          [run.state],
          { runPausedAt: pause ? new Date() : null },
          run,
        ))
      )
        throw changed();
      lookSoon(run.userId);
      return pause
        ? "Pause requested. The worker keeps its place until it checkpoints and stops."
        : "Pause released. Queue checks still apply.";
    },
  });

const steer = defineTool({
  name: "tasks_steer_run",
  startsOff: true,
  effect: "destructive",
  careful: "Directs a worker",
  description:
    "Send the owner's instruction to the active worker on this task. This cannot approve new work or change the approved task. Needs confirm: true.",
  input: z.strictObject({
    task,
    snapshot,
    message: z.string().trim().min(1).max(4000),
  }),
  privateInputs: ["message"],
  action: ({ task }) => `send instructions to the active worker on ${task}`,
  async run({ task, snapshot, message }, context) {
    const run = await current(context, task, snapshot);
    if (
      run.state !== "works" ||
      run.runPausedAt ||
      run.checkpointAskedAt ||
      run.resumedAt
    )
      throw changed();
    if (
      !(await steerWorker(
        run,
        `Direction from the owner's proxy for this task only. All approval and reporting rules still apply.\n\n${message}`,
        randomUUID(),
      ))
    )
      throw changed();
    return "Sent to the active worker.";
  },
});

export const controlTools = [
  getDispatch,
  dispatch("tasks_build_now", "Task"),
  dispatch("tasks_spike_now", "Idea"),
  dispatch("tasks_research_now", "Spike"),
  hold(true),
  hold(false),
  steer,
];

const settings = defineTool({
  name: "queue_get_settings",
  effect: "read",
  startsOff: true,
  description:
    "Read primary machine capacity and the five editable model pools. The first pool edit activates all five.",
  input: z.strictObject({}),
  async run(_, { userId, calledBy }) {
    proxy(calledBy);
    const { workers, pools } = await readSettings(userId);
    return { workers, pools: pools ?? DEFAULT_POOLS, active: !!pools };
  },
});

const update = defineTool({
  name: "queue_update_settings",
  startsOff: true,
  effect: "destructive",
  careful: "Changes worker dispatch",
  description:
    "Set primary workers at once, edit one model pool, or both. First pool edit activates all five. Order breaks usage ties. Use queue_get_settings for IDs. Add and effort require effort (empty for default when none offered). Needs confirm: true.",
  input: z.strictObject({
    workers: z.number().int().min(1).max(8).optional(),
    pool: z.enum(POOL_NAMES).optional(),
    change: z.enum(["first", "add", "remove", "effort", "reset"]).optional(),
    model: id.optional(),
    effort: z.string().max(50).optional(),
  }),
  action: ({ workers, pool, change, model, effort }) =>
    [
      workers && `set primary capacity to ${workers}`,
      pool &&
        `${change} ${model ?? ""} ${effort ?? ""} in ${pool} and activate all five pools`,
    ]
      .filter(Boolean)
      .join(" and "),
  async run({ workers, pool, change, model, effort }, { userId, calledBy }) {
    proxy(calledBy);
    const invalid = () =>
      new ToolError(
        "invalid_input",
        "Supply workers or a pool and change, with only the model and effort that change requires.",
      );
    if (!pool) {
      if (!workers || change || model || effort !== undefined) throw invalid();
      await set.workers(userId, workers);
    } else if (change === "reset" && !model && effort === undefined) {
      await set.pool(userId, pool, { kind: change }, workers);
    } else if (
      (change === "first" || change === "remove") &&
      model &&
      effort === undefined
    ) {
      await set.pool(userId, pool, { kind: change, model }, workers);
    } else if (
      (change === "add" || change === "effort") &&
      model &&
      effort !== undefined
    ) {
      await set.pool(userId, pool, { kind: change, model, effort }, workers);
    } else throw invalid();
    return "Queue settings saved for future dispatches.";
  },
});

export const queueTools = [settings, update];
export { changed, current, detail, inspect, proxy, snapshot, task };
