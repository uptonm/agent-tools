import {
  changeRun,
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

/** A task is tried this often by itself. Then it's the owner's. */
export const MOST_TRIES = 2;

/** The page that a notification about the queue opens. */
export const TASKS = "/tasks";

/** With these, a run isn't over. Only `waits` and `works` take a worker's place. */
export const OPEN: readonly RunState[] = ["waits", "works", "asks", "merging"];

/**
 * Ends a run. Linear hears of it first: a look that breaks off after that
 * does it again, and an issue that's already where it goes stays there.
 * `stopped` is no failed try.
 */
export async function end(
  run: Run,
  state: "done" | "failed" | "stopped",
  now: Date,
  more: RunChange = {},
): Promise<void> {
  const move = state === "done" ? complete : putBack;
  await move(run.userId, run.issueId);
  // A task that's done needs no yes any more.
  if (state === "done") await takeBack(run.userId, run.issueId);
  await changeRun(run, OPEN, { ...more, state, endedAt: now });
}

/**
 * A worker waits for the owner: it asked, or it ended without a report. Its
 * place is free, and the task is no failed try. The words are the worker's.
 */
export async function needsOwner(run: Run, words: string): Promise<void> {
  const { userId, id, task } = run;
  const asks = { state: "asks", question: words } as const;
  if (!(await changeRun(run, ["works", "asks"], asks))) return;
  await ask(userId, {
    ...{ kind: RUN_ASKS, about: id },
    notice: { title: `Question: ${task}`, text: "Its worker waits for you." },
  });
}
