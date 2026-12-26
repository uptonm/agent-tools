import { randomUUID } from "node:crypto";
import { NotSure, ToolError } from "@agent-tools/internal";
import { readPause } from "../db/pause";
import { changeObservedRun, type Run, reportedQuestion } from "../db/queue";
import { lastAnswerAt, record } from "../decisions/ask";
import { isOwnerUpdate } from "../texts/owner-update";
import { workersOf } from "../workers";
import type { WorkerHistory, WorkerNow } from "../workers/workers";
import {
  CLEAR_NO,
  end,
  HOUR_MS,
  LOOK_MS,
  QUIET_WORKER,
  READ_TWICE,
  RUN_ASKS,
  tellWorker,
  WORKER_UPDATE,
} from "./runs";
import { NEVER, NEVER_MAIN, stamp } from "./text";

/** After half an hour without progress, nudge the worker once. */
export const WAIT_MS = 1_800_000;

export const sendingAnswer = (heard?: string) =>
  ({ kind: "sending", id: randomUUID(), ...(heard && { heard }) }) as const;

export async function workerHistory(run: Run): Promise<WorkerHistory> {
  const afterTurn = run.workerTurn?.heard;
  if (afterTurn) return { afterTurn };
  return {
    since:
      run.answer === undefined
        ? undefined
        : await lastAnswerAt(run.userId, run.id, [RUN_ASKS, READ_TWICE]),
  };
}

function updateTurn(
  { workerTurn }: Run,
  id: string,
  kind: "watching" | "watching-empty" | "acknowledged" | "reminded",
  heard?: string,
) {
  const approvalId =
    workerTurn &&
    "approvalId" in workerTurn &&
    (workerTurn.kind !== "answer" || workerTurn.id === id)
      ? workerTurn.approvalId
      : undefined;
  return {
    kind,
    id,
    ...(approvalId && { approvalId }),
    ...(heard && { heard }),
  };
}

/** The runner identifies the turn that receives the answer. Another turn may need the owner. */
export async function deliverAnswer(
  run: Run,
  workerRun: string,
  approvalId: string,
  text: string,
): Promise<void> {
  const worker = workersOf(run.userId);
  const accounted = run.workerTurn?.heard;
  const before = await worker
    .look(workerRun, accounted ? { afterTurn: accounted } : undefined)
    .catch(() => undefined);
  const heard =
    before?.state === "done" &&
    !before.messageTruncated &&
    (!accounted || isOwnerUpdate(completedWords(before)))
      ? (before.messageTurn ?? accounted)
      : accounted;
  const turn = await worker.write(workerRun, text);
  try {
    await changeObservedRun(run, {
      workerTurn: {
        kind: "answer",
        id: turn,
        approvalId,
        ...(heard && heard !== turn && { heard }),
      },
    });
  } catch {
    // The message already reached the worker. Do not write it twice.
    throw new NotSure();
  }
}

function recordUpdate(
  run: Run,
  id: string,
  heard: string,
  words: string,
  kind: "watching" | "acknowledged" | "reminded",
  now: Date,
  replaces?: string,
) {
  const workerTurn = updateTurn(run, id, kind, heard);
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
          approvalId: workerTurn.approvalId,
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
          workerTurn,
          heardAt: now,
          toldAt: null,
          ...(replaces && { lastWords: null }),
        },
        transaction,
      ),
  );
}

/** Wakes an idle worker once after an answer or a completed watch turn. */
async function remind(
  run: Run,
  id: string,
  heard: string | undefined,
  now: Date,
) {
  if (!run.workerRun || (await readPause(run.userId))) return;
  const previous = heard ?? run.workerTurn?.heard;
  const workerTurn = updateTurn(run, id, "reminded", previous);
  if (!(await changeObservedRun(run, { workerTurn, heardAt: now }))) return;
  const never = run.reads ? NEVER : NEVER_MAIN;
  const text = `This reminder comes from the queue. It is no answer and no approval from the owner. If you need their answer, use the question report. Otherwise go on with your task or report with the command you started with. ${never}`;
  let retryTurn: string;
  try {
    retryTurn = await workersOf(run.userId).write(run.workerRun, text);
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
  // The reminder has reached the worker. A later look must never send it again.
  await changeObservedRun(
    { ...run, workerTurn },
    {
      workerTurn: {
        ...updateTurn(
          run,
          id,
          "reminded",
          previous === retryTurn ? undefined : previous,
        ),
        retryTurn,
      },
    },
  );
}

export function completedWords({
  earlierMessages = [],
  lastMessage,
}: WorkerNow) {
  return [...earlierMessages, lastMessage ?? ""].filter(Boolean).join("\n\n");
}

function updateWords(worker: WorkerNow): string | undefined {
  const {
    messageTurn,
    lastMessage,
    earlierMessages = [],
    messageTruncated,
  } = worker;
  if (
    messageTurn !== undefined &&
    !messageTruncated &&
    lastMessage !== undefined &&
    isOwnerUpdate(lastMessage) &&
    earlierMessages.every(isOwnerUpdate)
  ) {
    return completedWords(worker);
  }
}

/** Give a worker that ended with an update one chance to continue or report. */
export async function handleCompletedTurn(
  run: Run,
  worker: WorkerNow,
  now: Date,
): Promise<boolean> {
  const { workerTurn } = run;
  const { turn, messageTurn, isWatching } = worker;
  if (turn === undefined) return false;
  const words = updateWords(worker);
  const sameUpdate =
    (workerTurn?.kind === "watching" ||
      workerTurn?.kind === "acknowledged" ||
      workerTurn?.kind === "reminded") &&
    workerTurn.id === turn;
  const oldWords =
    messageTurn !== undefined &&
    messageTurn !== turn &&
    workerTurn?.heard === messageTurn &&
    !sameUpdate;
  const empty =
    !worker.messageTruncated &&
    ((!sameUpdate && !completedWords(worker).trim()) || oldWords);
  if (
    sameUpdate &&
    !worker.messageTruncated &&
    !completedWords(worker).trim()
  ) {
    // The runner may have no new words beyond the completed update already saved here.
    if (workerTurn.kind === "reminded") {
      if (
        run.toldAt === null &&
        now.getTime() - (run.heardAt ?? now).getTime() >= HOUR_MS &&
        (await changeObservedRun(run, { toldAt: now }))
      )
        tellWorker(run, QUIET_WORKER);
    } else if (
      workerTurn.kind === "acknowledged" ||
      now.getTime() - (run.heardAt ?? now).getTime() >= WAIT_MS
    ) {
      await remind(run, turn, undefined, now);
    }
    return true;
  }
  // A look can still see the completed, handled turn before the runner starts the next one.
  if (empty && workerTurn?.heard === turn) return true;
  if (empty) {
    const quietFor = now.getTime() - (run.heardAt ?? now).getTime();
    if (workerTurn?.kind === "reminded") {
      if (workerTurn.retryTurn === turn || quietFor >= LOOK_MS) {
        await end(run, run.reads ? "stopped" : "failed", now, {
          report: "Its worker ended without a message after the reminder.",
        });
      }
    } else if (!isWatching) {
      await remind(run, turn, messageTurn, now);
    } else if (
      workerTurn?.kind !== "watching-empty" ||
      workerTurn.id !== turn
    ) {
      await changeObservedRun(run, {
        workerTurn: updateTurn(
          run,
          turn,
          "watching-empty",
          messageTurn ?? workerTurn?.heard,
        ),
        heardAt: now,
        toldAt: null,
      });
    } else if (quietFor >= WAIT_MS) {
      await remind(run, turn, messageTurn, now);
    }
    return true;
  }
  if (words === undefined || messageTurn === undefined) return false;
  if (workerTurn?.kind === "reminded") {
    // A reminder limits writes to the worker, independently of what it says.
    if (workerTurn.id !== turn) {
      await recordUpdate(run, turn, messageTurn, words, "reminded", now);
    } else if (
      run.toldAt === null &&
      now.getTime() - (run.heardAt ?? now).getTime() >= HOUR_MS &&
      (await changeObservedRun(run, { toldAt: now }))
    ) {
      tellWorker(run, QUIET_WORKER);
    }
    return true;
  }
  if (workerTurn?.kind === "acknowledged" && workerTurn.id === turn) {
    await remind(run, turn, messageTurn, now);
    return true;
  }
  if (workerTurn?.kind === "watching" && workerTurn.id === turn) {
    if (now.getTime() - (run.heardAt ?? now).getTime() >= WAIT_MS) {
      await remind(run, turn, messageTurn, now);
    }
    return true;
  }
  if (isWatching) {
    await recordUpdate(run, turn, messageTurn, words, "watching", now);
    return true;
  }
  if (await recordUpdate(run, turn, messageTurn, words, "acknowledged", now)) {
    const workerTurn = updateTurn(run, turn, "acknowledged", messageTurn);
    await remind(
      { ...run, workerTurn, heardAt: now, toldAt: null },
      turn,
      messageTurn,
      now,
    );
  }
  return true;
}

/** Reclassify older queue questions when their worker's turn is still known. */
export async function clearOldUpdate(run: Run, now: Date): Promise<void> {
  if (
    !run.workerRun ||
    (run.workerTurn !== null && run.workerTurn.kind !== "unreported") ||
    (run.lastWords !== null && run.lastWords !== RUN_ASKS)
  )
    return;
  const since = await lastAnswerAt(run.userId, run.id, [RUN_ASKS, READ_TWICE]);
  if (await reportedQuestion(run, since)) return;

  const worker = await workersOf(run.userId).look(run.workerRun, {
    afterTurn: run.workerTurn?.heard,
    since,
  });
  const { state, turn, messageTurn, isWatching } = worker;
  if (state !== "done" || !turn) return;
  const allWords = completedWords(worker);
  if (!allWords.trim()) return;
  const words = updateWords(worker);
  // A legacy approval with explicit words of its own stays intact when its origin is unknown.
  if (run.workerTurn === null && !isOwnerUpdate(run.question ?? "")) return;
  if (words === undefined || messageTurn === undefined) {
    await changeObservedRun(run, {
      question: allWords,
      lastWords: RUN_ASKS,
      workerTurn: {
        kind: "question",
        ...(messageTurn && { heard: messageTurn }),
      },
    });
    return;
  }
  const kind = isWatching ? "watching" : "acknowledged";
  if (
    (await recordUpdate(run, turn, messageTurn, words, kind, now, RUN_ASKS)) &&
    !isWatching
  ) {
    const workerTurn = updateTurn(run, turn, kind, messageTurn);
    await remind(
      {
        ...run,
        state: "works",
        workerTurn,
        heardAt: now,
        toldAt: null,
        lastWords: null,
      },
      turn,
      messageTurn,
      now,
    );
  }
}
