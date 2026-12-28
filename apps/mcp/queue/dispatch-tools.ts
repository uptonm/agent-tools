import { randomUUID } from "node:crypto";
import { defineTool, type ToolContext, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { agentIdentity } from "../db/agent-profiles";
import {
  changeRun,
  finishKilledRun,
  moveInQueue,
  readSettings,
  startPlan,
} from "../db/queue";
import { workersOf } from "../workers";
import { commentByline } from "./comment-attribution";
import {
  changed,
  current,
  detail,
  inspect,
  proxy,
  snapshot,
  task,
} from "./controls";
import { addIssueComment, putBack } from "./linear";
import { lookSoon } from "./look";
import { dispatchLine } from "./order";
import { endQuestions } from "./runs";

const position = z
  .number()
  .int()
  .positive()
  .describe("One-based dispatch position. Use 1 for high priority.");
const enqueue = defineTool({
  name: "queue_enqueue",
  effect: "destructive",
  startsOff: true,
  careful: "Approves and queues",
  description:
    "Queue an approved task at a position. Only on the owner's explicit instruction to approve the exact text, supply the dispatch snapshot from tasks_get_dispatch for an unapproved task. Needs confirm: true.",
  input: z.strictObject({ task, position, snapshot: snapshot.optional() }),
  action: ({ task, position, snapshot }) =>
    `${snapshot ? "approve the exact text and " : ""}queue ${task} at position ${position}`,
  async preview({ task, snapshot }, { userId, calledBy }) {
    proxy(calledBy);
    if (!snapshot)
      return "Requires an existing approval. Dispatch checks still apply.";
    const seen = await inspect(userId, task);
    if (
      seen.approved ||
      seen.kind !== "Task" ||
      seen.dispatch?.snapshot !== snapshot
    )
      throw changed();
    return JSON.stringify(seen, null, 2);
  },
  async run({ task, position, snapshot }, { userId, calledBy }) {
    const agentId = proxy(calledBy);
    const {
      task: issue,
      plan,
      approved,
      stored,
      kind,
      action,
      open,
      observedEdit,
    } = await detail(userId, task);
    const line = await dispatchLine(userId, await readSettings(userId));
    if (!line?.allIssues.some((i) => i.id === issue.id) || open)
      throw changed();
    const entry = action?.entries[0];
    const texts = [];
    if (!approved) {
      if (
        kind !== "Task" ||
        !snapshot ||
        action?.snapshot !== snapshot ||
        !entry
      )
        throw changed();
      const identity = await agentIdentity(userId, agentId);
      texts.push({
        issueId: issue.id,
        plan: plan.id,
        version: entry.version,
        labels: entry.labels,
        approvedBy: identity?.name ?? agentId,
      });
    } else if (snapshot || !stored || stored.addedByRunId) throw changed();
    if (
      !(await startPlan(
        userId,
        { ...plan, adds: false },
        texts,
        new Date(),
        approved && stored ? [stored] : [],
        observedEdit,
        [issue.id],
        position,
      ))
    )
      throw changed();
    lookSoon(userId);
    return { task: issue.identifier, position, approved: true };
  },
});

async function place(
  context: ToolContext,
  key: string,
  to: number | { dequeue: true },
) {
  proxy(context.calledBy);
  const { userId } = context;
  const { task: issue, approved } = await detail(userId, key);
  const line = await dispatchLine(userId, await readSettings(userId));
  if (
    !line?.order.includes(issue.id) ||
    !(await moveInQueue(userId, issue.id, to))
  )
    throw changed();
  lookSoon(userId);
  return {
    task: issue.identifier,
    position: typeof to === "number" ? to : null,
    approved,
    approvalChanged: false,
  };
}

const dequeue = defineTool({
  name: "queue_dequeue",
  startsOff: true,
  effect: "destructive",
  careful: "Removes from queue",
  description:
    "Take a waiting task out of dispatch order. Keeps its Linear state, approval and history. Needs confirm: true.",
  input: z.strictObject({ task }),
  action: ({ task }) => `dequeue ${task} without changing its approval`,
  run: ({ task }, context) => place(context, task, { dequeue: true }),
});
const reorder = defineTool({
  name: "queue_reorder",
  startsOff: true,
  effect: "destructive",
  careful: "Changes dispatch order",
  description:
    "Move a waiting task to a dispatch position without approving or preempting work. Needs confirm: true.",
  input: z.strictObject({ task, position }),
  action: ({ task, position }) => `move ${task} to position ${position}`,
  run: ({ task, position }, context) => place(context, task, position),
});
const top = defineTool({
  name: "queue_move_to_top",
  startsOff: true,
  effect: "destructive",
  careful: "Changes dispatch order",
  description:
    "High priority. Move to the first slot for the next available worker once eligible. Never preempts or approves work. Needs confirm: true.",
  input: z.strictObject({ task }),
  action: ({ task }) => `move ${task} to the top of the queue`,
  run: ({ task }, context) => place(context, task, 1),
});

const target = {
  task,
  snapshot,
  reason: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .describe("Reason posted on the Linear issue."),
};
async function kill(
  context: ToolContext,
  input: { task: string; snapshot: string; reason: string },
  after?: "requeue" | "dequeue",
) {
  const { userId } = context;
  const agentId = proxy(context.calledBy);
  const run = await current(context, input.task, input.snapshot);
  const workers = workersOf(userId);
  const identity = await agentIdentity(userId, agentId);
  if (after) {
    if (
      run.state !== "works" ||
      run.runPausedAt ||
      run.checkpointAskedAt ||
      run.resumedAt ||
      !workers.steer ||
      !(await changeRun(
        run,
        ["works"],
        { runPausedAt: new Date(), afterCheckpoint: after },
        run,
      ))
    )
      throw changed();
  } else {
    if (
      !["works", "asks", "checkpoint"].includes(run.state) ||
      !(await finishKilledRun(run, "dequeue", async (tx) => {
        await endQuestions(run, tx);
        await workers.stop(run.workerRun);
        await putBack(userId, run.issueId);
      }))
    )
      throw changed();
  }
  lookSoon(userId);
  const message = after
    ? `Soft kill requested. Push a checkpoint, stop and ${after}.`
    : "Hard kill. Stopped without requesting a checkpoint and dequeued.";
  const id = randomUUID();
  try {
    await addIssueComment(userId, {
      id,
      issue: run.issueId,
      body:
        commentByline(userId, run.issueId, id, {
          agentId,
          name: identity?.name ?? agentId,
        }) +
        message +
        "\n\n" +
        input.reason,
    });
  } catch {
    throw new ToolError(
      "upstream",
      `${message} Could not post the reason on the issue.`,
    );
  }
  return message;
}
const soft = defineTool({
  name: "queue_soft_kill",
  startsOff: true,
  effect: "destructive",
  careful: "Stops after checkpoint",
  description:
    "Use the run snapshot from tasks_get_dispatch. Request a push and progress note before stopping. Choose requeue or dequeue. Posts the reason to Linear. Needs confirm: true.",
  input: z.strictObject({ ...target, after: z.enum(["requeue", "dequeue"]) }),
  action: ({ task, after, reason }) =>
    `checkpoint, stop and ${after} ${task}. Post in Linear: ${reason}`,
  run: (input, context) => kill(context, input, input.after),
});
const hard = defineTool({
  name: "queue_hard_kill",
  startsOff: true,
  effect: "destructive",
  careful: "Loses unsaved work",
  description:
    "Use the run snapshot from tasks_get_dispatch. Immediately stop and dequeue without a checkpoint. Preserves branch, PR and history. Posts the reason to Linear. Needs confirm: true.",
  input: z.strictObject(target),
  action: ({ task, reason }) =>
    `stop ${task} without checkpoint and dequeue it. Post in Linear: ${reason}`,
  run: (input, context) => kill(context, input),
});
export const dispatchTools = [enqueue, dequeue, reorder, top, soft, hard];
