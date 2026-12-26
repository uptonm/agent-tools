import { randomUUID } from "node:crypto";
import { NotSure, ToolError } from "@agent-tools/internal";
import { readPause } from "../db/pause";
import { changeObservedRun, type Run, reportedQuestion } from "../db/queue";
import { record } from "../decisions/ask";
import { workersOf } from "../workers";
import type { WorkerNow } from "../workers/workers";
import { CLEAR_NO, LOOK_MS, RUN_ASKS, WORKER_UPDATE } from "./runs";
import { NEVER, NEVER_MAIN, stamp } from "./text";

/** After half an hour without progress, nudge the worker once. */
export const WAIT_MS = 1_800_000;

export const sendingAnswer = () =>
  ({ kind: "sending", id: randomUUID() }) as const;

/** The runner identifies the turn that receives the answer. Another turn may need the owner. */
export async function deliverAnswer(
  run: Run,
  workerRun: string,
  approvalId: string,
  text: string,
): Promise<void> {
  const turn = await workersOf(run.userId).write(workerRun, text);
  try {
    await changeObservedRun(run, {
      workerTurn: { kind: "answer", id: turn, approvalId },
    });
  } catch {
    // The message already reached the worker. Do not write it twice.
    throw new NotSure();
  }
}

function recordUpdate(
  run: Run,
  id: string,
  words: string,
  kind: "watching" | "acknowledged",
  now: Date,
  replaces?: string,
) {
  const approvalId =
    run.workerTurn?.kind === "answer" && run.workerTurn.id === id
      ? run.workerTurn.approvalId
      : undefined;
  return record(
    run.userId,
    {
      kind: WORKER_UPDATE,
      about: run.id,
      replaces,
      shown: {
        title: `${run.task} worker update`,
        details: {
          task: run.task,
          tries: [{ model: run.model, words }],
          approvalId,
        },
        version: stamp(run.id, id),
      },
    },
    (transaction) =>
      changeObservedRun(
        run,
        {
          state: "works",
          report: words,
          workerTurn: { kind, id },
          heardAt: now,
          toldAt: null,
        },
        transaction,
      ),
  );
}

/** Wakes an idle worker once after an answer or a completed watch turn. */
async function remind(run: Run, id: string, now: Date) {
  if (!run.workerRun || (await readPause(run.userId))) return;
  const workerTurn = { kind: "reminded", id } as const;
  if (!(await changeObservedRun(run, { workerTurn, heardAt: now }))) return;
  const never = run.reads ? NEVER : NEVER_MAIN;
  const text = `Go on with your task, or report with the command you started with. Use the question report if you need another answer from the owner. ${never}`;
  try {
    await workersOf(run.userId).write(run.workerRun, text);
  } catch (error) {
    if (
      error instanceof NotSure ||
      (error instanceof ToolError && CLEAR_NO.includes(error.code))
    )
      return;
    await changeObservedRun(
      { ...run, workerTurn },
      { workerTurn: run.workerTurn, heardAt: run.heardAt },
    );
    throw error;
  }
}

/** Record a watched turn or the turn that received an answer, and give the
 * worker one chance to continue before asking the owner. */
export async function handleCompletedTurn(
  run: Run,
  worker: WorkerNow,
  now: Date,
): Promise<boolean> {
  const { workerTurn } = run;
  const { turn, messageTurn, lastMessage, isWatching } = worker;
  const recent = now.getTime() - (run.heardAt ?? now).getTime() < LOOK_MS;
  if (workerTurn?.kind === "sending" && recent) return true;
  if (turn === undefined) return false;
  if (workerTurn?.kind === "reminded") {
    // The runner may still show the old turn just after the write.
    return workerTurn.id === turn && recent;
  }
  const words = messageTurn === turn ? (lastMessage ?? "") : "";
  if (workerTurn?.kind === "acknowledged" && workerTurn.id === turn) {
    await remind(run, turn, now);
    return true;
  }
  if (workerTurn?.kind === "watching" && workerTurn.id === turn) {
    if (now.getTime() - (run.heardAt ?? now).getTime() >= WAIT_MS) {
      await remind(run, turn, now);
    }
    return true;
  }
  if (isWatching) {
    await recordUpdate(run, turn, words, "watching", now);
    return true;
  }
  if (workerTurn?.kind === "answer" && workerTurn.id === turn) {
    if (await recordUpdate(run, turn, words, "acknowledged", now)) {
      const workerTurn = { kind: "acknowledged", id: turn } as const;
      await remind({ ...run, workerTurn, heardAt: now }, turn, now);
    }
    return true;
  }
  return false;
}

/** Recover older automatic questions when the exact turn is still being watched
 * and there is no recorded question from the worker. */
export async function clearOldUpdate(run: Run, now: Date): Promise<void> {
  if (!run.workerRun || run.workerTurn !== null || run.lastWords !== null)
    return;
  const worker = await workersOf(run.userId).look(run.workerRun);
  const { state, turn, messageTurn, lastMessage, isWatching } = worker;
  if (
    state === "done" &&
    isWatching &&
    turn &&
    messageTurn === turn &&
    lastMessage !== undefined &&
    run.question === lastMessage &&
    !(await reportedQuestion(run))
  ) {
    if (await recordUpdate(run, turn, lastMessage, "watching", now, RUN_ASKS))
      return;
  }
  await changeObservedRun(run, { workerTurn: { kind: "question" } });
}
