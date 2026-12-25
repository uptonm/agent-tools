import {
  approvals,
  changeRun,
  findRun,
  type Run,
  type RunChange,
  type RunState,
  takeBack,
} from "../db/queue";
import { ask } from "../decisions/ask";
import { complete, putBack } from "./linear";

/** Their entries in `decision-kinds.ts`. */
export const START_PLAN = "start-plan";
export const RUN_ASKS = "run-asks";
export const FAILED_TWICE = "task-failed-twice";
export const READ_TWICE = "read-twice";
export const PLAN_PAUSED = "plan-paused";

/** A task is tried this often by itself. Then it's the owner's. */
export const MOST_TRIES = 2;

/** The page that a notification about the queue opens. */
export const TASKS = "/tasks";

/** With these, whatever a run was sent to said a clear no, and says the same next time. Anything else may pass. */
export const CLEAR_NO = [
  "invalid_input",
  "not_found",
  "ambiguous",
  "not_allowed",
];

/** With these, a run isn't over. Only `waits` and `works` take a worker's place. */
export const OPEN: readonly RunState[] = [
  ...(["waits", "works", "asks"] as const),
  ...(["read", "merging", "merged"] as const),
];

/**
 * Ends a run, and only from the state that it was read in: a report that came
 * in since then counts, and this doesn't. Only the owner's stop ends any run
 * that isn't over. Linear hears of it first: a look that breaks off after that
 * does it again, and an issue that's already where it goes stays there.
 * `stopped` is no failed try. A reader's end changes nothing in Linear, and
 * no yes: the task is its author's. A run never ends before its task's yes:
 * a look that began before the yes ends it too, and that try has to count.
 */
export async function end(
  run: Pick<Run, "userId" | "id" | "issueId" | "state">,
  state: "done" | "failed" | "stopped",
  now: Date,
  more: RunChange = {},
  from: readonly RunState[] = [run.state],
): Promise<void> {
  const { userId, id, issueId } = run;
  const still = await findRun(userId, id);
  if (!still || !from.includes(still.state)) return;
  const move = state === "done" ? complete : putBack;
  if (!still.reads) await move(userId, issueId);
  const yes = (await approvals(userId)).get(issueId)?.approvedAt;
  const endedAt = yes && yes > now ? yes : now;
  const ended = await changeRun(run, from, { ...more, state, endedAt });
  // A task that's done needs no yes any more.
  if (ended && state === "done" && !still.reads) {
    await takeBack(userId, issueId);
  }
}

/**
 * A worker waits for the owner: it asked, or it ended without a report. Its
 * place is free, and the task is no failed try. The words are the worker's.
 * An answer to an earlier question goes: it was never one to this.
 */
export async function needsOwner(run: Run, words: string): Promise<void> {
  const { userId, id, task } = run;
  const asks = { state: "asks", question: words, answer: null } as const;
  if (!(await changeRun(run, ["works", "asks"], asks))) return;
  await ask(userId, {
    ...{ kind: RUN_ASKS, about: id },
    notice: { title: `Question: ${task}`, text: "Its worker waits for you." },
  });
}
