import { randomUUID } from "node:crypto";
import { NotSure, ToolError } from "@agent-tools/internal";
import { readPause } from "../db/pause";
import {
  changeObservedRun,
  type Run,
  reportedQuestion,
  withWorkingRun,
} from "../db/queue";
import { isUnfinished, lastAnswerAt, record } from "../decisions/ask";
import { isOwnerUpdate } from "../texts/owner-update";
import { workersOf } from "../workers";
import type { WorkerNow } from "../workers/workers";
import {
  CLEAR_NO,
  end,
  HOUR_MS,
  LOOK_MS,
  needsOwner,
  QUIET_WORKER,
  READ_TWICE,
  RUN_ASKS,
  tellWorker,
  WORKER_UPDATE,
} from "./runs";
import { NEVER, stamp, WORKER_RULES } from "./text";

/** After half an hour without progress, nudge the worker once. */
export const WAIT_MS = 1_800_000;

const MOST_QUESTION = 40_000;
const MORE_IN_THREAD =
  "Earlier or incomplete words are in the worker's thread.";

export const sendingAnswer = () =>
  ({ kind: "sending", id: randomUUID() }) as const;

/** An answer never accounts for any text the worker wrote while it waited. */
export async function deliverAnswer(
  run: Run,
  approvalId: string,
  text: string,
): Promise<boolean> {
  const turn = await withWorkingRun(
    run,
    (worker) => workersOf(run.userId).write(worker, text),
    "works",
    run,
  );
  if (turn === undefined) return false;
  try {
    await changeObservedRun(run, {
      workerTurn: { kind: "answer", id: turn, approvalId },
    });
  } catch {
    // The message already reached the worker. Do not write it twice.
    throw new NotSure();
  }
  return true;
}

type Reminder = Extract<NonNullable<Run["workerTurn"]>, { before?: string }>;

/** The previous turn's last message is not a response to this turn. */
function wordsOf({ messages, lastMessage }: WorkerNow): readonly string[] {
  return messages ?? (lastMessage ? [lastMessage] : []);
}

function recordUpdate(
  run: Run,
  words: string,
  workerTurn: Reminder,
  now: Date,
  replaces?: string,
) {
  const change = {
    state: "works",
    workerTurn,
    report: words || null,
    heardAt: now,
    toldAt: null,
    ...(replaces && { lastWords: null }),
  } as const;
  if (!words && !replaces) return changeObservedRun(run, change);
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
        version: stamp(run.id, workerTurn.id, workerTurn.kind, words),
      },
    },
    (transaction) => changeObservedRun(run, change, transaction),
  );
}

const updateOnly = (words: readonly string[], incomplete?: boolean) =>
  !incomplete && words.length > 0 && words.every(isOwnerUpdate);

function observation(worker: WorkerNow) {
  return stamp(worker.turn, wordsOf(worker), worker.incomplete);
}

async function finishReminder(
  run: Run,
  marker: Reminder,
  worker: WorkerNow,
  now: Date,
  refused = false,
) {
  const words = wordsOf(worker);
  const unchanged = refused || marker.before === observation(worker);
  const initial = run.report ?? "";
  if (unchanged && marker.firstIsUpdate) {
    await changeObservedRun(run, {
      workerTurn: {
        ...marker,
        id: worker.turn ?? "",
        kind: "quiet",
        before: observation(worker),
      },
    });
    return;
  }
  if (!unchanged && updateOnly(words, worker.incomplete)) {
    await recordUpdate(
      run,
      words.join("\n\n"),
      {
        ...marker,
        id: worker.turn ?? "",
        kind: "quiet",
        before: observation(worker),
      },
      now,
    );
    return;
  }
  if (
    !worker.incomplete &&
    !words.length &&
    (!initial || marker.firstIsUpdate)
  ) {
    await end(run, run.reads ? "stopped" : "failed", now, {
      report: "Its worker ended without a message after the reminder.",
    });
    return;
  }
  const displayed = (unchanged && words.length ? words : [initial, ...words])
    .filter(Boolean)
    .join("\n\n");
  const cut = worker.incomplete || displayed.length > MOST_QUESTION;
  const question = cut
    ? `${MORE_IN_THREAD}\n\n${displayed
        .slice(-(MOST_QUESTION - MORE_IN_THREAD.length - 2))
        .replace(/^[\uDC00-\uDFFF]/u, "")}`.trimEnd()
    : displayed;
  await needsOwner(run, question, true);
}

/** Claim the write before sending, so concurrent looks cannot send twice. */
async function remind(
  run: Run,
  marker: Reminder,
  now: Date,
  worker?: WorkerNow,
) {
  if (!run.workerRun || (await readPause(run.userId))) return;
  const claim = { ...marker, kind: "reminding" } as const;
  if (!(await changeObservedRun(run, { workerTurn: claim, heardAt: now })))
    return;
  const claimed = { ...run, workerTurn: claim, heardAt: now };
  const rules = run.reads ? NEVER : WORKER_RULES;
  const text = `This reminder comes from the queue. The owner has not seen what you wrote, and nobody has answered or approved anything. If you need the owner's answer, send your whole question using the question report. Otherwise go on with your task or report with the command you started with. ${rules}`;
  let retryTurn: string | undefined;
  try {
    retryTurn = await withWorkingRun(
      claimed,
      (thread) => workersOf(run.userId).write(thread, text),
      run.state === "asks" ? "asks" : "works",
    );
    if (retryTurn === undefined) return;
  } catch (error) {
    if (error instanceof NotSure) return;
    const refused = error instanceof ToolError && CLEAR_NO.includes(error.code);
    if (worker && refused) {
      await finishReminder(claimed, claim, worker, now, true);
      return;
    }
    await changeObservedRun(claimed, {
      workerTurn: refused ? { kind: "question" } : run.workerTurn,
      heardAt: run.heardAt,
    });
    if (!refused) throw error;
    return;
  }
  const reminded = { ...claim, kind: "reminded", retryTurn } as const;
  if (!worker) {
    await recordUpdate(claimed, run.question ?? "", reminded, now, RUN_ASKS);
  } else {
    await changeObservedRun(claimed, { workerTurn: reminded });
  }
}

export async function handleCompletedTurn(
  run: Run,
  worker: WorkerNow,
  now: Date,
) {
  const { workerTurn } = run;
  const id = worker.turn ?? "";
  const quietFor = now.getTime() - (run.heardAt ?? now).getTime();
  const current = observation(worker);
  if (workerTurn?.kind === "quiet") {
    if (
      workerTurn.before !== current &&
      updateOnly(wordsOf(worker), worker.incomplete)
    ) {
      await recordUpdate(
        run,
        wordsOf(worker).join("\n\n"),
        { ...workerTurn, id, before: current },
        now,
      );
    } else if (
      workerTurn.before !== current &&
      (wordsOf(worker).length || worker.incomplete)
    ) {
      await finishReminder(run, workerTurn, worker, now);
    } else if (
      run.toldAt === null &&
      quietFor >= HOUR_MS &&
      (await changeObservedRun(run, { toldAt: now }))
    ) {
      tellWorker(run, QUIET_WORKER);
    }
    return;
  }
  if (workerTurn?.kind === "reminding" || workerTurn?.kind === "reminded") {
    const beforeWrite =
      (workerTurn.id === id || workerTurn.before === undefined) &&
      workerTurn.retryTurn !== id;
    if (
      quietFor < LOOK_MS &&
      (workerTurn.kind === "reminding" ||
        beforeWrite ||
        workerTurn.before === current)
    )
      return;
    await finishReminder(run, workerTurn, worker, now);
    return;
  }
  if (workerTurn?.kind === "sending") {
    if (quietFor < LOOK_MS) return;
  }
  if (
    workerTurn?.kind === "answer" &&
    workerTurn.id !== id &&
    quietFor < LOOK_MS
  )
    return;

  const approvalId =
    workerTurn && "approvalId" in workerTurn
      ? workerTurn.approvalId
      : undefined;
  const words = wordsOf(worker);
  const last = words.at(-1) ?? "";
  const marker = {
    kind: "watching",
    id,
    ...(approvalId && { approvalId }),
    before: current,
    firstIsUpdate: updateOnly(words, worker.incomplete),
  } as const;
  if (workerTurn?.kind === "watching" && workerTurn.before === current) {
    if (!worker.isWatching || quietFor >= WAIT_MS) {
      await remind(run, workerTurn, now, worker);
    }
    return;
  }
  if (await recordUpdate(run, last, marker, now)) {
    if (!worker.isWatching) {
      await remind(
        {
          ...run,
          report: last,
          workerTurn: marker,
          heardAt: now,
          toldAt: null,
        },
        marker,
        now,
        worker,
      );
    }
  }
}

/** Old automatic questions get their first reminder before they leave Waiting. */
export async function clearOldUpdate(run: Run, now: Date): Promise<void> {
  if (!run.workerRun || (run.lastWords !== null && run.lastWords !== RUN_ASKS))
    return;
  const { workerTurn } = run;
  if (workerTurn?.kind === "question") return;
  if (
    run.lastWords === null &&
    !(await isUnfinished(run.userId, RUN_ASKS, run.id))
  )
    return;
  const since = await lastAnswerAt(run.userId, run.id, [RUN_ASKS, READ_TWICE]);
  if (await reportedQuestion(run, since)) return;
  if (workerTurn?.kind === "reminding") {
    // A missed acknowledgment is no proof that the reminder was delivered.
    if (now.getTime() - (run.heardAt ?? now).getTime() >= LOOK_MS) {
      await changeObservedRun(run, { workerTurn: { kind: "question" } });
    }
    return;
  }
  await remind(
    run,
    {
      kind: "watching",
      id: "",
      firstIsUpdate: isOwnerUpdate(run.question ?? ""),
    },
    now,
  );
}
