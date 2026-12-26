import { randomUUID } from "node:crypto";
import { NotSure, ToolError } from "@agent-tools/internal";
import { readPause } from "../db/pause";
import { changeObservedRun, type Run, reportedQuestion } from "../db/queue";
import { lastAnswerAt, record } from "../decisions/ask";
import { isOwnerUpdate } from "../texts/owner-update";
import { workersOf } from "../workers";
import type { WorkerNow } from "../workers/workers";
import {
  CLEAR_NO,
  READ_TWICE,
  RUN_ASKS,
  tellWorker,
  WORKER_UPDATE,
} from "./runs";
import { NEVER, NEVER_MAIN, stamp } from "./text";

/** After half an hour without progress, nudge the worker once. */
export const WAIT_MS = 1_800_000;

export const sendingAnswer = () =>
  ({ kind: "sending", id: randomUUID() }) as const;

function updateTurn(
  { workerTurn }: Run,
  id: string,
  kind: "watching" | "acknowledged" | "reminded",
) {
  const approvalId =
    workerTurn &&
    "approvalId" in workerTurn &&
    (workerTurn.kind !== "answer" || workerTurn.id === id)
      ? workerTurn.approvalId
      : undefined;
  return { kind, id, ...(approvalId && { approvalId }) };
}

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
  kind: "watching" | "acknowledged" | "reminded",
  now: Date,
  replaces?: string,
) {
  const workerTurn = updateTurn(run, id, kind);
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
async function remind(run: Run, id: string, now: Date) {
  if (!run.workerRun || (await readPause(run.userId))) return;
  const workerTurn = updateTurn(run, id, "reminded");
  if (!(await changeObservedRun(run, { workerTurn, heardAt: now }))) return;
  const never = run.reads ? NEVER : NEVER_MAIN;
  const text = `This reminder comes from the queue. It is no answer and no approval from the owner. If you need their answer, use the question report. Otherwise go on with your task or report with the command you started with. ${never}`;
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

/** Uncertain or incomplete words still need the owner. */
const OWNER_REQUEST =
  /[?？]|\b(?:please|choose|decide|approve|approval|confirm|pick|select|your (?:answer|input|decision|permission|choice|help|guidance)|need you|should (?:i|we)|may i|can (?:i|we|you)|could (?:i|we|you)|would you|let me know|tell me|which|prefer|whether|you (?:need|must|should)|waiting (?:on|for) you)\b/iu;

export function completedWords({
  earlierMessages = [],
  lastMessage,
}: WorkerNow) {
  return [...earlierMessages, lastMessage ?? ""].filter(Boolean).join("\n\n");
}

function updateWords({
  turn,
  messageTurn,
  lastMessage,
  earlierMessages = [],
  messageTruncated,
}: WorkerNow): string | undefined {
  if (
    turn &&
    turn === messageTurn &&
    !messageTruncated &&
    lastMessage !== undefined &&
    isOwnerUpdate(lastMessage) &&
    !earlierMessages.some(
      (words) => !isOwnerUpdate(words) && OWNER_REQUEST.test(words),
    )
  ) {
    return lastMessage;
  }
}

/** Give a worker that ended with an update one chance to continue or report. */
export async function handleCompletedTurn(
  run: Run,
  worker: WorkerNow,
  now: Date,
): Promise<boolean> {
  const { workerTurn } = run;
  const { turn, isWatching } = worker;
  if (turn === undefined) return false;
  const words = updateWords(worker);
  if (words === undefined) return false;
  if (workerTurn?.kind === "reminded") {
    // A reminder limits writes to the worker, independently of what it says.
    if (workerTurn.id !== turn) {
      await recordUpdate(run, turn, words, "reminded", now);
    } else if (
      !isWatching &&
      run.toldAt === null &&
      now.getTime() - (run.heardAt ?? now).getTime() >= WAIT_MS &&
      (await changeObservedRun(run, { toldAt: now }))
    ) {
      tellWorker(run, "Its worker hasn't reported since the reminder.");
    }
    return true;
  }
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
  if (await recordUpdate(run, turn, words, "acknowledged", now)) {
    const workerTurn = updateTurn(run, turn, "acknowledged");
    await remind({ ...run, workerTurn, heardAt: now, toldAt: null }, turn, now);
  }
  return true;
}

/** Reclassify older queue questions when their worker's turn is still known. */
export async function clearOldUpdate(run: Run, now: Date): Promise<void> {
  if (
    !run.workerRun ||
    run.workerTurn !== null ||
    (run.lastWords !== null && run.lastWords !== RUN_ASKS)
  )
    return;
  const worker = await workersOf(run.userId).look(run.workerRun);
  const { state, turn, messageTurn, lastMessage, isWatching } = worker;
  const allWords = completedWords(worker);
  const words = updateWords(worker);
  if (
    state === "done" &&
    turn &&
    turn === messageTurn &&
    lastMessage !== undefined &&
    isOwnerUpdate(lastMessage) &&
    (run.question === lastMessage || run.question === allWords)
  ) {
    const since = await lastAnswerAt(run.userId, run.id, [
      RUN_ASKS,
      READ_TWICE,
    ]);
    if (!(await reportedQuestion(run, since))) {
      if (words === undefined) {
        await changeObservedRun(run, {
          ...(run.question !== allWords && {
            question: allWords,
            lastWords: RUN_ASKS,
          }),
          workerTurn: { kind: "question" },
        });
        return;
      }
      const kind = isWatching ? "watching" : "acknowledged";
      if (await recordUpdate(run, turn, words, kind, now, RUN_ASKS)) {
        if (!isWatching) {
          const workerTurn = updateTurn(run, turn, kind);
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
            now,
          );
        }
        return;
      }
    }
  }
  await changeObservedRun(run, { workerTurn: { kind: "question" } });
}
