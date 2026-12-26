import { randomUUID } from "node:crypto";
import { NotSure } from "@agent-tools/internal";
import { readPause } from "../db/pause";
import { changeObservedRun, type Run, reportedQuestion } from "../db/queue";
import { record } from "../decisions/ask";
import { workersOf } from "../workers";
import type { WorkerNow } from "../workers/workers";
import { LOOK_MS, RUN_ASKS, WORKER_UPDATE } from "./runs";
import { NEVER, NEVER_MAIN, stamp } from "./text";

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

/** Wakes an idle worker once after it acknowledged the answer. */
async function remind(run: Run, id: string, now: Date) {
  if (!run.workerRun || (await readPause(run.userId))) return;
  const workerTurn = { kind: "reminded", id } as const;
  if (!(await changeObservedRun(run, { workerTurn, heardAt: now }))) return;
  const never = run.reads ? NEVER : NEVER_MAIN;
  const text = `Go on with your task, or report with the command you started with. Use the question report if you need another answer from the owner. ${never}`;
  try {
    await workersOf(run.userId).write(run.workerRun, text);
  } catch (error) {
    if (error instanceof NotSure) return;
    await changeObservedRun(
      { ...run, workerTurn },
      { workerTurn: run.workerTurn },
    );
    throw error;
  }
}

/** A completed turn needs no new question while its watch can wake it, or while
 * we follow up on the exact turn that received an answer. */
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
  const words = messageTurn === turn ? (lastMessage ?? "") : "";
  if (isWatching) {
    if (workerTurn?.kind !== "watching" || workerTurn.id !== turn) {
      await recordUpdate(run, turn, words, "watching", now);
    }
    return true;
  }
  if (workerTurn?.kind === "answer" && workerTurn.id === turn) {
    if (await recordUpdate(run, turn, words, "acknowledged", now)) {
      const workerTurn = { kind: "acknowledged", id: turn } as const;
      await remind({ ...run, workerTurn }, turn, now);
    }
    return true;
  }
  if (workerTurn?.kind === "acknowledged" && workerTurn.id === turn) {
    await remind(run, turn, now);
    return true;
  }
  return workerTurn?.kind === "reminded" && workerTurn.id === turn && recent;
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
