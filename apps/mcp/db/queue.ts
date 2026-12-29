import { randomUUID } from "node:crypto";
import { seal, ToolError, unseal } from "@agent-tools/internal";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  notInArray,
  or,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { settings } from "../server/settings";
import type { Transaction } from "./agents";
import { db } from "./client";
import { activity } from "./schema/activity";
import { pauses } from "./schema/agents";
import { approvals as callApprovals } from "./schema/approvals";
import { machineDrains } from "./schema/machines";
import {
  type Difficulty,
  type ModelChoice,
  type ModelPools,
  type Picked,
  type PoolMember,
  type PoolName,
  queueAdmissions,
  queuePressure,
  queueSettings,
  type RunState,
  runs,
  type Stops,
  type TaskLabelState,
  type TaskRouting,
  tasks,
  workerTaskOrigins,
} from "./schema/queue";
import { checkedSession, sessionOf } from "./task-sessions";

export type {
  Difficulty,
  ModelChoice,
  ModelPools,
  Picked,
  PoolMember,
  PoolName,
  RunState,
  Stops,
  TaskLabelState,
  TaskRouting,
  Transaction,
};

export interface Settings {
  readonly dequeued?: readonly string[] | null;
  readonly dispatchOrder?: readonly string[] | null;
  readonly skipped?: Record<string, string> | null;
  readonly taskEdit?: typeof queueSettings.$inferSelect.taskEdit;
  readonly workers: number;
  readonly models: readonly string[];
  readonly efforts: Readonly<Record<string, string>>;
  readonly pools?: ModelPools | null;
  readonly projects: readonly Picked[];
  readonly toldLowAt: Date | null;
  readonly restsSince: Date | null;
}

/** Until the owner sets something: two workers, and nothing to work on. */
const START: Settings = {
  ...{ workers: 2, models: [], efforts: {} },
  ...{ projects: [], toldLowAt: null, restsSince: null },
};

export async function readSettings(
  userId: string,
  database: Pick<ReturnType<typeof db>, "select"> = db(),
): Promise<Settings> {
  const [row] = await database
    .select()
    .from(queueSettings)
    .where(eq(queueSettings.userId, userId));
  return row ?? START;
}

export async function saveSettings(
  userId: string,
  change: Partial<Settings>,
): Promise<void> {
  await db()
    .insert(queueSettings)
    .values({ ...START, ...change, userId })
    .onConflictDoUpdate({ target: queueSettings.userId, set: change });
}

/**
 * Changes what's saved by what's saved at that moment. The row is held from
 * the read to the write, so of two presses at once the second one sees what
 * the first one did, and neither is lost.
 */
export async function changeSettings(
  userId: string,
  change: (saved: Settings) => Partial<Settings>,
): Promise<void> {
  await db().transaction(async (transaction) => {
    // So that there's a row to hold.
    await transaction
      .insert(queueSettings)
      .values({ ...START, userId })
      .onConflictDoNothing();
    const [saved] = await transaction
      .select()
      .from(queueSettings)
      .where(eq(queueSettings.userId, userId))
      .for("update");
    const next = change(saved ?? START);
    if (Object.keys(next).length === 0) return;
    await transaction
      .update(queueSettings)
      .set(next)
      .where(eq(queueSettings.userId, userId));
  });
}

/** A complete Linear read seeds old installations once. Later reads only
 * remove closed issues and append discoveries. Never overwrite a concurrent
 * approval, change of projects or move with an older Linear snapshot. */
export async function reconcileOrder(
  userId: string,
  settings: Settings,
  ids: readonly string[],
) {
  const excluded = new Set(settings.dequeued);
  const present = new Set(ids.filter((id) => !excluded.has(id)));
  const order = [
    ...new Set([
      ...(settings.dispatchOrder ?? []).filter((id) => present.has(id)),
      ...present,
    ]),
  ];
  if (JSON.stringify(order) === JSON.stringify(settings.dispatchOrder ?? []))
    return order;
  const [saved] = await db()
    .update(queueSettings)
    .set({ dispatchOrder: order })
    .where(
      and(
        eq(queueSettings.userId, userId),
        sameOrder(settings.dispatchOrder),
        sql`${queueSettings.dequeued} is not distinct from ${settings.dequeued ? JSON.stringify(settings.dequeued) : null}::jsonb`,
        sql`${queueSettings.projects}::jsonb = ${JSON.stringify(settings.projects)}::jsonb`,
      ),
    )
    .returning({ userId: queueSettings.userId });
  return saved ? order : undefined;
}

const sameOrder = (order: Settings["dispatchOrder"]) =>
  sql`${queueSettings.dispatchOrder} is not distinct from ${order ? JSON.stringify(order) : null}::jsonb`;

/** Move before another issue, or to the end. A reservation that wins the
 * settings lock first makes the move fail. Moving never writes an approval. */
export async function moveInQueue(
  userId: string,
  issueId: string,
  before: string | null | number | { dequeue: true },
) {
  return db().transaction(async (transaction) => {
    const [saved] = await transaction
      .select()
      .from(queueSettings)
      .where(eq(queueSettings.userId, userId))
      .for("update");
    const order = saved?.dispatchOrder;
    if (
      !order?.includes(issueId) ||
      before === issueId ||
      (typeof before === "string" && !order.includes(before)) ||
      (typeof before === "number" && (before < 1 || before > order.length))
    )
      return false;
    if (
      (
        await openBuilders(
          userId,
          typeof before === "string" ? [issueId, before] : [issueId],
          transaction,
        )
      ).size
    )
      return false;
    const next = order.filter((id) => id !== issueId);
    const remove = before !== null && typeof before === "object";
    if (!remove)
      next.splice(
        typeof before === "number"
          ? before - 1
          : before === null
            ? next.length
            : next.indexOf(before),
        0,
        issueId,
      );
    await transaction
      .update(queueSettings)
      .set({
        dispatchOrder: next,
        restsSince: null,
        ...(remove && { dequeued: [...(saved?.dequeued ?? []), issueId] }),
      })
      .where(eq(queueSettings.userId, userId));
    return true;
  });
}

export async function recordSkips(
  userId: string,
  order: readonly string[],
  skipped: Record<string, string>,
  at: Date,
) {
  const updated = await db()
    .update(queueSettings)
    .set({ skipped })
    .where(
      and(
        eq(queueSettings.userId, userId),
        sameOrder(order),
        sql`${queueSettings.skipped} is distinct from ${JSON.stringify(skipped)}::jsonb`,
      ),
    )
    .returning({ userId: queueSettings.userId });
  // An unchanged sample still counts towards pressure. Avoid replacing the
  // settings row (and invalidating Tasks) just to record the same skips.
  if (!updated.length) {
    const [same] = await db()
      .select({ userId: queueSettings.userId })
      .from(queueSettings)
      .where(
        and(
          eq(queueSettings.userId, userId),
          sameOrder(order),
          sql`${queueSettings.skipped} = ${JSON.stringify(skipped)}::jsonb`,
        ),
      );
    if (!same) return;
  }
  const quarter = 15 * 60 * 1000;
  const bucket = new Date(Math.floor(at.getTime() / quarter) * quarter);
  const reasons = Object.values(skipped);
  const sample = {
    at,
    machine: reasons.filter((reason) => reason === "machine").length,
    model: reasons.filter((reason) => reason === "model").length,
  };
  await db()
    .insert(queuePressure)
    .values({ userId, bucket, ...sample })
    .onConflictDoUpdate({
      target: [queuePressure.userId, queuePressure.bucket],
      set: sample,
      setWhere: gt(sql`excluded.at`, queuePressure.at),
    })
    .catch(() => console.error("Could not record queue pressure."));
}

/** The owner's yes for one task. */
export type Approved = Omit<
  SavedApproval,
  | "id"
  | "userId"
  | "labels"
  | "startNow"
  | "encryptedApprovedBy"
  | "encryptedRetryBy"
> & {
  readonly labels: TaskLabelState | null;
  readonly nowAt: Date | null;
  readonly approvedBy?: string | undefined;
  /** Null for the owner's retry. Undefined until the task gets extra tries. */
  readonly retryBy?: string | null | undefined;
};

const taskApprover = (userId: string, issueId: string) =>
  JSON.stringify(["task-approver", userId, issueId]);
const taskRetry = (userId: string, issueId: string) =>
  JSON.stringify(["task-retry", userId, issueId]);
type SavedApproval = typeof tasks.$inferSelect;

/** A previous app can change the text while leaving the label snapshot behind. */
const labelsOf = ({
  labels,
  version,
}: Pick<SavedApproval, "labels" | "version">) =>
  labels?.version === version ? labels.state : null;

/** Every yes of this owner, by Linear's ID of the issue. */
export async function approvals(
  userId: string,
  issueIds?: readonly string[],
): Promise<Map<string, Approved>> {
  if (issueIds?.length === 0) return new Map();
  const rows = await db()
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        issueIds && inArray(tasks.issueId, [...issueIds]),
      ),
    );
  return new Map(
    rows.map(({ encryptedApprovedBy, encryptedRetryBy, startNow, ...row }) => [
      row.issueId,
      {
        ...row,
        labels: labelsOf(row),
        nowAt: startNow?.version === row.version ? new Date(startNow.at) : null,
        ...(encryptedApprovedBy !== null && {
          approvedBy: unseal(
            key(),
            taskApprover(userId, row.issueId),
            encryptedApprovedBy,
          ),
        }),
        ...(encryptedRetryBy !== null && {
          retryBy: JSON.parse(
            unseal(key(), taskRetry(userId, row.issueId), encryptedRetryBy),
          ) as string | null,
        }),
      },
    ]),
  );
}

export async function rememberWorkerTask(
  userId: string,
  issueId: string,
  runId: string,
) {
  await db().insert(workerTaskOrigins).values({ userId, issueId, runId });
}

export async function workerTasks(userId: string, issueIds: readonly string[]) {
  if (issueIds.length === 0) return new Map<string, string>();
  const rows = await db()
    .select({
      issueId: workerTaskOrigins.issueId,
      runId: workerTaskOrigins.runId,
    })
    .from(workerTaskOrigins)
    .where(
      and(
        eq(workerTaskOrigins.userId, userId),
        inArray(workerTaskOrigins.issueId, [...issueIds]),
      ),
    );
  return new Map(rows.map(({ issueId, runId }) => [issueId, runId]));
}

/** Issues whose builder already has a place, even if Linear has not moved yet. */
export async function openBuilders(
  userId: string,
  issueIds?: readonly string[],
  within: Pick<Transaction, "select"> = db(),
) {
  const rows = await within
    .select({ issueId: runs.issueId })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        isNull(runs.reads),
        isNull(runs.endedAt),
        issueIds && inArray(runs.issueId, [...issueIds]),
      ),
    );
  return new Set(rows.map(({ issueId }) => issueId));
}

/** The text that a yes is for. */
type Text = Pick<Approved, "issueId" | "version" | "plan" | "approvedBy"> &
  Partial<Pick<Approved, "labels" | "nowAt">>;

/** Saves a yes for each of these texts, all or none. A newer one replaces the one before. */
export async function approve(
  userId: string,
  texts: readonly Text[],
  approvedAt: Date,
  addedByRunId: string | null = null,
  within?: Transaction,
  priority: readonly string[] = texts
    .filter((t) => t.nowAt)
    .map((t) => t.issueId),
): Promise<void> {
  if (!within) {
    return db().transaction((transaction) =>
      approve(userId, texts, approvedAt, addedByRunId, transaction, priority),
    );
  }
  await within
    .insert(queueSettings)
    .values({ ...START, userId })
    .onConflictDoNothing();
  const [saved] = await within
    .select()
    .from(queueSettings)
    .where(eq(queueSettings.userId, userId))
    .for("update");
  const added = new Set([...priority, ...texts.map((t) => t.issueId)]);
  const dispatchOrder = [
    ...new Set([
      ...priority,
      ...(saved?.dispatchOrder ?? []).filter((id) => !added.has(id)),
      ...texts.map((t) => t.issueId),
    ]),
  ];
  await within
    .update(queueSettings)
    .set({
      dispatchOrder,
      restsSince: null,
      dequeued: saved?.dequeued?.filter((id) => !added.has(id)),
    })
    .where(eq(queueSettings.userId, userId));
  if (texts.length === 0) return;
  const repos = new Map(saved?.projects.map(({ id, repo }) => [id, repo]));
  await within
    .insert(queueAdmissions)
    .values(
      texts.map(({ issueId, version, plan }) => ({
        userId,
        issueId,
        version,
        repo: repos.get(plan) ?? "",
        approvedAt,
        queuedAt: approvedAt,
      })),
    )
    .onConflictDoNothing();
  const said = { approvedAt, addedByRunId };
  await within
    .insert(tasks)
    .values(
      texts.map(({ labels, approvedBy, nowAt, ...text }) => ({
        ...text,
        ...said,
        startNow: nowAt
          ? { version: text.version, at: nowAt.toISOString() }
          : null,
        userId,
        labels: labels ? { version: text.version, state: labels } : null,
        encryptedApprovedBy:
          approvedBy === undefined
            ? null
            : seal(key(), taskApprover(userId, text.issueId), approvedBy),
      })),
    )
    .onConflictDoUpdate({
      target: [tasks.userId, tasks.issueId],
      set: {
        ...said,
        version: sql`excluded.version`,
        plan: sql`excluded.plan`,
        encryptedApprovedBy: sql`excluded.encrypted_approved_by`,
        encryptedRetryBy: null,
        labels: sql`excluded.labels`,
        startNow: sql`excluded.start_now`,
      },
    });
}

/** Gives the same approved task two more tries, without changing who approved its text. */
export async function grantTaskRetry(
  userId: string,
  before: Approved,
  approvedAt: Date,
  retryBy: string | null,
) {
  const rows = await db()
    .update(tasks)
    .set({
      approvedAt,
      encryptedRetryBy: seal(
        key(),
        taskRetry(userId, before.issueId),
        JSON.stringify(retryBy),
      ),
    })
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.issueId, before.issueId),
        eq(tasks.version, before.version),
        eq(tasks.plan, before.plan),
        eq(tasks.approvedAt, before.approvedAt),
      ),
    )
    .returning({ id: tasks.id });
  return rows.length > 0;
}

/**
 * The owner's yes to a plan, in one step: a yes for each of these texts, and
 * with `adds`, the project goes into the queue first. All of it or nothing.
 * False, and nothing changes, when the queue isn't as the owner saw it any
 * more: the project is in it with another repo, or they took it out.
 */
export async function startPlan(
  userId: string,
  { id, name, repo, adds }: Picked & { readonly adds: boolean },
  texts: readonly Text[],
  approvedAt: Date,
  promote: readonly Approved[] = [],
  observedEdit?: string,
  priority?: readonly string[],
  enqueueAt?: number,
): Promise<boolean> {
  const picked: Picked = { id, name, repo };
  return db().transaction(async (transaction) => {
    // So that there's a row to hold: of two presses at once, the second one sees what the first one did.
    await transaction
      .insert(queueSettings)
      .values({ ...START, userId })
      .onConflictDoNothing();
    const [saved = START] = await transaction
      .select()
      .from(queueSettings)
      .where(eq(queueSettings.userId, userId))
      .for("update");
    const inQueue = saved.projects.find((one) => one.id === id);
    if (inQueue ? inQueue.repo !== repo : !adds) return false;
    const issueIds = [...texts, ...promote].map(({ issueId }) => issueId);
    const edit = saved.taskEdit;
    const remaining = (saved.dispatchOrder ?? []).filter(
      (key) => !issueIds.includes(key),
    );
    if (
      enqueueAt !== undefined &&
      (issueIds.length !== 1 ||
        enqueueAt < 1 ||
        enqueueAt > remaining.length + 1)
    )
      return false;
    if (
      edit?.id !== observedEdit ||
      edit?.pending.some(
        ({ issueId, until }) =>
          issueIds.includes(issueId) && until > Date.now(),
      )
    )
      return false;
    if (issueIds.length > 0) {
      // Reservation holds this same row until its builder has a place.
      await transaction
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.userId, userId), inArray(tasks.issueId, issueIds)))
        .orderBy(asc(tasks.issueId))
        .for("update");
      if ((await openBuilders(userId, issueIds, transaction)).size > 0)
        return false;
    }
    for (const previous of promote) {
      const [current] = await transaction
        .select({ id: tasks.id })
        .from(tasks)
        .where(currentApproval(userId, previous));
      if (!current) return false;
    }
    if (enqueueAt === undefined)
      for (const previous of promote) {
        await transaction
          .update(tasks)
          .set({
            startNow: {
              version: previous.version,
              at: approvedAt.toISOString(),
            },
          })
          .where(currentApproval(userId, previous));
      }
    if (!inQueue) {
      await transaction
        .update(queueSettings)
        .set({ projects: [...saved.projects, picked] })
        .where(eq(queueSettings.userId, userId));
    }
    await approve(
      userId,
      texts,
      approvedAt,
      null,
      transaction,
      priority ??
        [...promote, ...texts.filter((t) => t.nowAt)].map((t) => t.issueId),
    );
    if (enqueueAt !== undefined) {
      remaining.splice(enqueueAt - 1, 0, ...issueIds);
      await transaction
        .update(queueSettings)
        .set({ dispatchOrder: remaining })
        .where(eq(queueSettings.userId, userId));
    }
    return true;
  });
}

/**
 * Takes a plan and every yes it has out together. When checking for a finished
 * plan, pass `since`: a yes that came later keeps it in the queue. Then
 * there's something new to do. The settings' row is held, as a yes that
 * starts a plan holds it, so one of the two sees what the other did.
 */
export async function leavePlan(
  userId: string,
  plan: string,
  since?: Date,
): Promise<boolean> {
  return db().transaction(async (transaction) => {
    const [saved] = await transaction
      .select()
      .from(queueSettings)
      .where(eq(queueSettings.userId, userId))
      .for("update");
    if (!saved?.projects.some(({ id }) => id === plan)) return false;
    const ofPlan = and(eq(tasks.userId, userId), eq(tasks.plan, plan));
    if (since !== undefined) {
      const [fresh] = await transaction
        .select({ issueId: tasks.issueId })
        .from(tasks)
        .where(and(ofPlan, gte(tasks.approvedAt, since)))
        .limit(1);
      if (fresh) return false;
    }
    await transaction
      .update(queueSettings)
      .set({ projects: saved.projects.filter(({ id }) => id !== plan) })
      .where(eq(queueSettings.userId, userId));
    await transaction.delete(tasks).where(ofPlan);
    if (since === undefined) {
      await transaction
        .update(runs)
        .set({ approvalWithdrawnAt: new Date() })
        .where(
          and(
            eq(runs.userId, userId),
            eq(runs.plan, plan),
            isNull(runs.reads),
            isNull(runs.endedAt),
          ),
        );
    }
    return true;
  });
}

/** How many tries of each task failed since its yes, by Linear's ID of the issue. */
export async function failedTries(
  userId: string,
): Promise<Map<string, number>> {
  const rows = await db()
    .select({ issueId: runs.issueId, count: sql<number>`count(*)::int` })
    .from(runs)
    .innerJoin(
      tasks,
      and(eq(tasks.userId, runs.userId), eq(tasks.issueId, runs.issueId)),
    )
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.state, "failed"),
        isNull(runs.reads),
        // Also one that ended in the same millisecond as the yes.
        gte(runs.endedAt, tasks.approvedAt),
      ),
    )
    .groupBy(runs.issueId);
  return new Map(rows.map(({ issueId, count }) => [issueId, count]));
}

/** Takes a yes back: the task is done, or it starts only with the next yes. */
export async function takeBack(userId: string, issueId: string): Promise<void> {
  await db()
    .delete(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.issueId, issueId)));
}

const key = () => settings().KEY_ENCRYPTION_KEY;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** What a run has in words. Each is sealed, and the next worker of its task gets the last three. */
const WORDS = {
  text: "encryptedText",
  question: "encryptedQuestion",
  answer: "encryptedAnswer",
  answerAgent: "encryptedAnswerAgent",
  report: "encryptedReport",
} as const;
type Words = keyof typeof WORDS;

/** Whose run it is, is part of the seal: words that were moved to another row don't open. */
const labelOf = (userId: string, id: string, what: Words) =>
  `${userId}/run/${id}/${what}`;

type Row = typeof runs.$inferSelect;

function toRun(row: Row) {
  const {
    session: _session,
    fixingAt: _fixingAt,
    encryptedText,
    encryptedQuestion,
    encryptedAnswer,
    encryptedAnswerAgent,
    encryptedReport,
    ...plain
  } = row;
  const open = (what: Words, sealed: string | null) =>
    sealed === null
      ? undefined
      : unseal(key(), labelOf(row.userId, row.id, what), sealed);
  return {
    ...plain,
    text: open("text", encryptedText) ?? "",
    question: open("question", encryptedQuestion),
    // Sealed anew each time, so it also tells the same words from words that were asked again.
    sealedQuestion: encryptedQuestion,
    answer: open("answer", encryptedAnswer),
    answerAgent: open("answerAgent", encryptedAnswerAgent),
    report: open("report", encryptedReport),
  };
}

export type Run = ReturnType<typeof toRun>;

const authorOf = (userId: string, issueId: string, version: string) =>
  and(
    eq(runs.userId, userId),
    eq(runs.issueId, issueId),
    eq(runs.version, version),
    isNull(runs.reads),
    isNull(runs.endedAt),
  );

/** What a new run starts with. Its ID is made first, because its text names it. The rest is a reader's. */
export type NewRun = Pick<
  Run,
  "id" | "issueId" | "task" | "plan" | "attempt" | "model" | "text" | "version"
> &
  Partial<
    Pick<
      Run,
      | "reads"
      | "commit"
      | "pullRequest"
      | "startedAt"
      | "taskApprovedAt"
      | "addedBy"
      | "primaryOnly"
      | "previousEnvironment"
      | "routing"
      | "question"
      | "answer"
      | "answerAgent"
    >
  >;

/** Saves a run before its worker starts. False, and nothing saved, when the task has a run that isn't over, or that run a reader. */
export async function addRun(
  userId: string,
  { text, question, answer, answerAgent, ...run }: NewRun,
  within: Pick<ReturnType<typeof db>, "insert"> = db(),
): Promise<boolean> {
  const encrypt = (what: Words, words: string) =>
    seal(key(), labelOf(userId, run.id, what), words);
  const added = await within
    .insert(runs)
    .values({
      ...run,
      userId,
      state: "waits",
      pendingLaunches: 0,
      encryptedText: encrypt("text", text),
      ...(question !== undefined && {
        encryptedQuestion: encrypt("question", question),
      }),
      ...(answer !== undefined && {
        encryptedAnswer: encrypt("answer", answer),
      }),
      ...(answerAgent !== undefined && {
        encryptedAnswerAgent: encrypt("answerAgent", answerAgent),
      }),
    })
    .onConflictDoNothing()
    .returning({ id: runs.id });
  return added.length > 0;
}

/** Two looks can observe different raises under the same approval. */
const currentApproval = (userId: string, yes: Approved) =>
  and(
    eq(tasks.userId, userId),
    eq(tasks.issueId, yes.issueId),
    eq(tasks.version, yes.version),
    eq(tasks.approvedAt, yes.approvedAt),
  );

/** Combine this pickup's observation with the latest labels under the same yes. */
export async function rememberPickupLabels(
  userId: string,
  yes: Approved,
  observe: (saved: TaskLabelState | null) => TaskLabelState,
  needsHandoff: (run: Run, routing: TaskRouting) => boolean,
  endHandoffQuestions: (run: Run, transaction: Transaction) => Promise<void>,
) {
  return db().transaction(async (transaction) => {
    const approval = currentApproval(userId, yes);
    const [row] = await transaction
      .select({ labels: tasks.labels, version: tasks.version })
      .from(tasks)
      .where(approval)
      .for("update");
    if (!row) return undefined;
    const labels = observe(labelsOf(row));
    await transaction
      .update(tasks)
      .set({ labels: { version: yes.version, state: labels } })
      .where(approval);
    const [rowOfRun] = await transaction
      .select()
      .from(runs)
      .where(
        and(
          authorOf(userId, yes.issueId, yes.version),
          inArray(runs.state, [
            "waits",
            "works",
            "asks",
            "read",
            "merging",
            "handoff",
          ]),
        ),
      )
      .for("update");
    const run = rowOfRun && toRun(rowOfRun);
    const previous = run?.routing;
    const routing = labels.routing;
    const changed =
      previous &&
      (previous.difficulty !== routing.difficulty ||
        previous.risk !== routing.risk);
    let handoff = false;
    if (run && changed) {
      // A queued launch must keep its original request text on every resend.
      // A replacement gets a new request and reads the current labels.
      handoff =
        run.state === "waits" ||
        run.state === "read" ||
        run.state === "merging" ||
        run.state === "handoff" ||
        needsHandoff(run, routing);
      await changeRun(
        run,
        [run.state],
        {
          routing: { ...previous, ...routing },
          ...(handoff && {
            state: "handoff",
            ...(run.state !== "handoff" && { toldAt: null }),
          }),
        },
        undefined,
        transaction,
      );
      if (handoff) await endHandoffQuestions(run, transaction);
    }
    return { labels, handoff };
  });
}

/** Serialize a pause with reservation. A launch that won the lock is already committed to a worker. */
export async function canPauseTask(
  transaction: Transaction,
  userId: string,
  yes: Approved,
) {
  const [saved] = await transaction
    .select({ id: tasks.issueId })
    .from(tasks)
    .where(currentApproval(userId, yes))
    .for("update");
  return (
    !!saved &&
    !(await openBuilders(userId, [yes.issueId], transaction)).has(yes.issueId)
  );
}

/** Reserve the run only under the approval and classification used to pick it. */
export async function addTaskRun(
  userId: string,
  yes: Approved,
  labels: TaskLabelState,
  run: NewRun,
  order: readonly string[],
  paused: (transaction: Transaction) => Promise<boolean>,
): Promise<"reserved" | "changed" | "passed" | "reordered"> {
  return db().transaction(async (transaction) => {
    const [current] = await transaction
      .select({ id: queueSettings.userId })
      .from(queueSettings)
      .where(and(eq(queueSettings.userId, userId), sameOrder(order)))
      .for("no key update");
    if (!current) return "reordered";
    const [saved] = await transaction
      .select({
        same: sql<boolean>`${tasks.labels}::jsonb is not distinct from ${JSON.stringify({ version: yes.version, state: labels })}::jsonb`,
      })
      .from(tasks)
      .where(currentApproval(userId, yes))
      .for("update");
    if (!saved || (await paused(transaction))) return "passed";
    if (!saved.same) return "changed";
    const added = await addRun(
      userId,
      {
        ...run,
        issueId: yes.issueId,
        version: yes.version,
        taskApprovedAt: yes.approvedAt,
      },
      transaction,
    );
    return added ? "reserved" : "passed";
  });
}

/** A worker raises the labels of its own open task and of its current run together. */
export async function raiseRunLabels(
  { userId, issueId, id, version }: Run,
  agentId: string | undefined,
  update: (routing: TaskRouting, approved: TaskLabelState) => TaskRouting,
  needsHandoff: (
    model: string,
    current: NonNullable<Run["routing"]>,
    routing: TaskRouting,
  ) => boolean,
  endHandoffQuestions: (transaction: Transaction) => Promise<void>,
) {
  return db().transaction(async (transaction) => {
    const ofTask = and(
      eq(tasks.userId, userId),
      eq(tasks.issueId, issueId),
      eq(tasks.version, version),
    );
    const [approved] = await transaction
      .select({ labels: tasks.labels, version: tasks.version })
      .from(tasks)
      .where(ofTask)
      .for("update");
    const saved = approved && labelsOf(approved);
    if (!saved) return undefined;
    const ofRun = and(
      authorOf(userId, issueId, version),
      eq(runs.id, id),
      inArray(runs.state, ["works", "asks"]),
      agentId ? or(isNull(runs.agentId), eq(runs.agentId, agentId)) : undefined,
    );
    const [run] = await transaction
      .select({ routing: runs.routing, model: runs.model })
      .from(runs)
      .where(ofRun)
      .for("update");
    if (!run?.routing) return undefined;
    const routing = update(run.routing, saved);
    const handoff = needsHandoff(run.model, run.routing, routing);
    await transaction
      .update(runs)
      .set({
        ...(agentId && { agentId }),
        routing: { ...run.routing, ...routing },
        ...(handoff && { state: "handoff", toldAt: null }),
      })
      .where(ofRun);
    if (handoff) await endHandoffQuestions(transaction);
    const labels = {
      version,
      state: { ...saved, routing: update(saved.routing, saved) },
    };
    await transaction.update(tasks).set({ labels }).where(ofTask);
    return { routing, handoff };
  });
}

/** Tell once when cleanup of this same handoff has been unable to finish. */
export async function claimHandoffNotice(
  { userId, id, version }: Pick<Run, "userId" | "id" | "version">,
  now: Date,
  since: Date,
) {
  const [claimed] = await db()
    .update(runs)
    .set({ toldAt: now })
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        eq(runs.version, version),
        eq(runs.state, "handoff"),
        isNull(runs.toldAt),
        sql`coalesce(${runs.heardAt}, ${runs.startedAt}, ${runs.createdAt}) <= ${since.toISOString()}::timestamptz`,
      ),
    )
    .returning({ task: runs.task });
  return claimed?.task;
}

/** Keep a place for the old builder until it stops and Linear has put the task back. */
export async function finishHandoff(
  {
    userId,
    id,
    issueId,
    version,
  }: Pick<Run, "userId" | "id" | "issueId" | "version">,
  now: Date,
  release: (run: Run) => Promise<boolean | string>,
) {
  await db().transaction(async (transaction) => {
    const [approved] = await transaction
      .select({ version: tasks.version })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.issueId, issueId)))
      .for("update");
    if (approved && approved.version !== version) return;
    const pending = and(
      eq(runs.userId, userId),
      eq(runs.id, id),
      eq(runs.issueId, issueId),
      eq(runs.version, version),
      eq(runs.state, "handoff"),
    );
    const [run] = await transaction
      .select()
      .from(runs)
      .where(pending)
      .for("update");
    if (!run) return;
    const released = await release(toRun(run));
    if (!released) return;
    const session =
      typeof released === "string"
        ? run.session
          ? checkedSession(run.session, released)
          : sessionOf(released)
        : undefined;
    await transaction
      .update(runs)
      .set({ state: "stopped", endedAt: now, session })
      .where(pending);
  });
}

/** Serialize actual launch per reservation, for builders and readers. */
export async function dispatchRun(
  { userId, id, version }: Pick<Run, "userId" | "id" | "version">,
  launch: () => Promise<string>,
  machine: { id: string; name: string },
): Promise<string | undefined> {
  return db().transaction(async (transaction) => {
    const [ready] = await transaction
      .select({ session: runs.session, destination: runs.startEnvironment })
      .from(runs)
      .where(
        and(
          eq(runs.userId, userId),
          eq(runs.id, id),
          eq(runs.version, version),
          eq(runs.state, "waits"),
          isNotNull(runs.startedAt),
        ),
      )
      .for("update");
    if (!ready) return;
    if (ready.destination && ready.destination !== machine.id)
      throw new Error("The launch destination changed.");
    if (ready.session) {
      const saved = checkedSession(ready.session, null);
      if (saved.environmentId !== machine.id)
        throw new Error("The launch already belongs to another machine.");
      return saved.threadId;
    }
    const thread = await launch();
    const session = sessionOf(`${machine.id}/${thread}`, machine.name);
    await transaction
      .update(runs)
      .set({
        session,
        pickedUpAt: sql`coalesce(${runs.pickedUpAt}, clock_timestamp())`,
      })
      .where(eq(runs.id, id));
    return thread;
  });
}

/** Only a launch recorded under the reservation lock can become a working run. */
export async function confirmDispatch(
  { userId, id }: Pick<Run, "userId" | "id">,
  workerRun: string,
  now: Date,
) {
  return db().transaction(async (tx) => {
    const [row] = await tx
      .select({ session: runs.session, state: runs.state })
      .from(runs)
      .where(and(eq(runs.userId, userId), eq(runs.id, id)))
      .for("update");
    if (!row?.session)
      throw new Error("Dispatch has no recorded task session.");
    checkedSession(row.session, workerRun);
    if (row.state === "waits" || row.state === "handoff") {
      await tx
        .update(runs)
        .set({
          workerRun,
          ...(row.state === "waits" && {
            state: "works" as const,
            pendingLaunches: 0,
            startDeferred: false,
            heardAt: now,
            toldAt: null,
            cordonedMachines: null,
          }),
        })
        .where(eq(runs.id, id));
    }
    return row.state;
  });
}

/** Steering and resuming reuse the launch. Older workers predate session
 * snapshots, so keep their original environment as the machine label. */
export async function ensureWorkerSession(
  { userId, id, workerRun }: Pick<Run, "userId" | "id" | "workerRun">,
  within: Pick<Transaction, "select" | "update"> = db(),
) {
  if (!workerRun) throw new Error("Missing task worker.");
  const where = and(
    eq(runs.userId, userId),
    eq(runs.id, id),
    eq(runs.workerRun, workerRun),
  );
  const [row] = await within
    .select({ session: runs.session })
    .from(runs)
    .where(where);
  if (!row) throw new Error("The worker does not belong to this task run.");
  if (row.session) checkedSession(row.session, workerRun);
  else
    await within
      .update(runs)
      .set({ session: sessionOf(workerRun) })
      .where(and(where, isNull(runs.session)));
}

export async function recordConflict(run: Run) {
  const { userId, id } = run;
  await ensureWorkerSession(run);
  await db()
    .update(runs)
    .set({ fixingAt: sql`coalesce(${runs.fixingAt},clock_timestamp())` })
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        eq(runs.state, "works"),
        isNotNull(runs.workerRun),
      ),
    );
}

const approvalForRun = ({
  userId,
  issueId,
  version,
}: Pick<Run, "userId" | "issueId" | "version">) =>
  and(
    eq(tasks.userId, userId),
    eq(tasks.issueId, issueId),
    eq(tasks.version, version),
  );

/** Re-picking a project does not restore a running task's withdrawn approval. */
export async function runIsApproved(
  run: Pick<Run, "userId" | "id" | "issueId" | "version">,
) {
  const [row] = await db()
    .select({ withdrawn: runs.approvalWithdrawnAt, yes: tasks.approvedAt })
    .from(runs)
    .leftJoin(tasks, approvalForRun(run))
    .where(and(eq(runs.userId, run.userId), eq(runs.id, run.id)));
  return row !== undefined && approvalStands(row.withdrawn, row.yes);
}

const approvalStands = (withdrawn: Date | null, yes: Date | null) =>
  withdrawn === null || (yes !== null && yes > withdrawn);

/** Either the approved transition wins the task lock, or withdrawal does. */
export async function changeApprovedRun(
  run: Pick<Run, "userId" | "id" | "issueId" | "version">,
  from: readonly RunState[],
  change: RunChange,
  asRead?: Partial<RunRead>,
  within?: Transaction,
): Promise<boolean> {
  if (!within)
    return db().transaction((tx) =>
      changeApprovedRun(run, from, change, asRead, tx),
    );
  const [yes] = await within
    .select({ at: tasks.approvedAt })
    .from(tasks)
    .where(approvalForRun(run))
    .for("update");
  const [saved] = await within
    .select({ withdrawn: runs.approvalWithdrawnAt })
    .from(runs)
    .where(and(eq(runs.userId, run.userId), eq(runs.id, run.id)))
    .for("update");
  return (
    saved !== undefined &&
    approvalStands(saved.withdrawn, yes?.at ?? null) &&
    changeRun(run, from, change, asRead, within)
  );
}

/** Claim the end before moving Linear. The old run holds its place until both are saved. */
export async function endRun(
  run: Pick<Run, "userId" | "id" | "issueId" | "version" | "reads">,
  from: readonly RunState[],
  {
    state,
    now,
    more = {},
    withdraw = state === "done",
    onlyUnsent = false,
  }: {
    state: "done" | "failed" | "stopped";
    now: Date;
    more?: RunChange;
    withdraw?: boolean;
    onlyUnsent?: boolean;
  },
  release: () => Promise<unknown>,
) {
  const approval = and(
    eq(tasks.userId, run.userId),
    eq(tasks.issueId, run.issueId),
    eq(tasks.version, run.version),
  );
  return db().transaction(async (transaction) => {
    const approved = transaction
      .select({ at: tasks.approvedAt })
      .from(tasks)
      .where(approval);
    const [yes] = await (run.reads ? approved : approved.for("update"));
    const endedAt = yes && yes.at > now ? yes.at : now;
    const stopped = await changeRun(
      run,
      from,
      { ...more, state, endedAt },
      { onlyUnsent },
      transaction,
    );
    if (!stopped) return false;
    if (!run.reads) {
      await release();
      if (withdraw && yes) await transaction.delete(tasks).where(approval);
    }
    return true;
  });
}

/** A stopped observation only withdraws the yes if that run still owns the task. */
export const stopAndWithdraw = (
  run: Pick<Run, "userId" | "id" | "issueId" | "version" | "reads" | "state">,
  now: Date,
  release: () => Promise<unknown>,
) =>
  endRun(run, [run.state], { state: "stopped", now, withdraw: true }, release);

/** Stop targets the run on the page. True means its handoff still needs cleanup. */
export async function stopTaskRun(
  run: Run,
  now: Date,
  stoppable: readonly RunState[],
  release: (
    author: Run,
    reader: Run | undefined,
    handoff: boolean,
  ) => Promise<void>,
) {
  return db().transaction(async (transaction) => {
    const approval = and(
      eq(tasks.userId, run.userId),
      eq(tasks.issueId, run.issueId),
      eq(tasks.version, run.version),
    );
    const [yes] = await transaction
      .select({ at: tasks.approvedAt })
      .from(tasks)
      .where(approval)
      .for("update");
    const openRun = async (id: string, states: readonly RunState[]) => {
      const [row] = await transaction
        .select()
        .from(runs)
        .where(
          and(
            eq(runs.userId, run.userId),
            eq(runs.id, id),
            isNull(runs.endedAt),
            inArray(runs.state, [...states]),
          ),
        )
        .for("update");
      return row && toRun(row);
    };
    const author = await openRun(run.reads ?? run.id, [
      ...stoppable,
      "handoff",
    ]);
    if (!author) return false;
    const reader = run.reads ? await openRun(run.id, stoppable) : undefined;
    if (run.reads && !reader) return false;
    const handoff =
      author.state === "handoff" ||
      (author.state === "waits" &&
        (author.startedAt === null || author.heardAt !== null));
    await release(author, reader, handoff);
    await transaction.delete(tasks).where(approval);
    const endedAt = yes && yes.at > now ? yes.at : now;
    const stopped = { state: "stopped", endedAt } as const;
    if (reader)
      await changeRun(reader, [reader.state], stopped, undefined, transaction);
    // A handoff can still have a start or a Linear move in flight. Its own
    // cleanup finishes it. The withdrawn approval prevents a replacement.
    await changeRun(
      author,
      [author.state],
      handoff ? { state: "handoff" } : stopped,
      undefined,
      transaction,
    );
    return handoff;
  });
}

/** Takes a run away that never had a worker, because Linear didn't let it start. */
export async function removeRun({ userId, id }: Pick<Run, "userId" | "id">) {
  await db()
    .delete(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        inArray(runs.state, ["waits", "handoff"]),
        isNull(runs.startedAt),
        isNull(runs.session),
        isNull(runs.workerRun),
      ),
    );
}

/** A run of this owner's by our own ID. With an agent, only a run of its own. */
export async function findRun(
  userId: string,
  id: string,
  agentId?: string,
): Promise<Run | undefined> {
  // Anything else is nobody's run, such as what the runner calls one.
  if (!UUID.test(id)) return undefined;
  const [row] = await db()
    .select()
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        agentId === undefined ? undefined : eq(runs.agentId, agentId),
      ),
    );
  return row && toRun(row);
}

export const START_PENDING =
  "The queue doesn't know yet that you started. Say it again in a few minutes.";

/** The state of the named run an agent owns or may claim. A start may still be unconfirmed. */
export async function workerRunFor(
  userId: string,
  agentId: string,
  id: string,
) {
  if (!UUID.test(id)) return undefined;
  const [run] = await db()
    .select({ id: runs.id, state: runs.state })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        or(isNull(runs.agentId), eq(runs.agentId, agentId)),
        inArray(runs.state, ["waits", "works", "asks"]),
      ),
    );
  return run;
}

/** Saves the first agent that names a run that can still hear from its worker. */
export async function claimRun(
  userId: string,
  id: string,
  agentId: string,
  activeOnly = false,
): Promise<Run | undefined> {
  if (!UUID.test(id)) return undefined;
  const [row] = await db()
    .update(runs)
    .set({ agentId })
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        activeOnly
          ? or(isNull(runs.agentId), eq(runs.agentId, agentId))
          : isNull(runs.agentId),
        inArray(
          runs.state,
          activeOnly ? ["works", "asks"] : ["waits", "works", "asks"],
        ),
      ),
    )
    .returning();
  return row && toRun(row);
}

/** The dispatch line needs routing and state, never a worker's words.
 * Keep the same order as listRuns so the latest builder and reader win. */
const standing = {
  state: runs.state,
  lastWords: runs.lastWords,
  commit: runs.commit,
  startDeferred: runs.startDeferred,
  cordonedMachines: runs.cordonedMachines,
};
export type StandingRun = Pick<Run, keyof typeof standing>;

export function planRuns(userId: string, since: Date) {
  return db()
    .select({
      ...standing,
      id: runs.id,
      issueId: runs.issueId,
      reads: runs.reads,
      endedAt: runs.endedAt,
      routing: runs.routing,
      model: runs.model,
    })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        or(isNull(runs.endedAt), gt(runs.endedAt, since)),
      ),
    )
    .orderBy(asc(runs.createdAt), asc(runs.id));
}

/** Dispatch only needs the places already taken. A recent finish matters
 * solely for the low-queue notification, even after the last place is free. */
export function dispatchRuns(userId: string) {
  return db()
    .select({
      issueId: runs.issueId,
      plan: runs.plan,
      model: runs.model,
      primaryOnly: runs.primaryOnly,
      state: runs.state,
      cordonedMachines: runs.cordonedMachines,
      startEnvironment: runs.startEnvironment,
      pendingLaunches: runs.pendingLaunches,
      startDeferred: runs.startDeferred,
    })
    .from(runs)
    .where(and(eq(runs.userId, userId), isNull(runs.endedAt)));
}

export async function finishedSince(userId: string, since: Date) {
  const rows = await db()
    .select({ id: runs.id })
    .from(runs)
    .where(and(eq(runs.userId, userId), gt(runs.endedAt, since)))
    .limit(1);
  return rows.length > 0;
}

/** The runs that aren't over, the oldest first, and then those that ended since `since`. */
export async function listRuns(
  userId: string,
  since: Date,
  settlingOnly = false,
): Promise<Run[]> {
  const rows = await db()
    .select()
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        or(isNull(runs.endedAt), gt(runs.endedAt, since)),
        settlingOnly
          ? or(
              eq(runs.state, "merged"),
              and(
                eq(runs.state, "works"),
                isNotNull(runs.checkpointedAt),
                isNull(runs.resumedAt),
              ),
            )
          : undefined,
      ),
    )
    .orderBy(asc(runs.createdAt), asc(runs.id));
  return rows.map(toRun);
}

export async function openTaskRun(userId: string, issueId: string) {
  const [row] = await db()
    .select()
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.issueId, issueId),
        isNull(runs.reads),
        isNull(runs.endedAt),
      ),
    );
  return row && toRun(row);
}

/** The runs of a task that are over, the last one first, without their readers. */
export async function endedRuns(
  userId: string,
  issueId: string,
): Promise<Run[]> {
  const rows = await db()
    .select()
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.issueId, issueId),
        isNull(runs.reads),
        isNotNull(runs.endedAt),
      ),
    )
    .orderBy(desc(runs.endedAt))
    .limit(20);
  return rows.map(toRun);
}

/** The last PR a builder named, including one older than the recent tries. */
export async function latestTaskPull(userId: string, issueId: string) {
  const [found] = await db()
    .select({
      pullRequest: runs.pullRequest,
      stops: runs.stops,
      state: runs.state,
    })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.issueId, issueId),
        isNull(runs.reads),
        isNotNull(runs.endedAt),
        isNotNull(runs.pullRequest),
      ),
    )
    .orderBy(desc(runs.endedAt), desc(runs.createdAt))
    .limit(1);
  return found;
}

/** The readers of a run, the first one first. */
export async function readersOf({
  userId,
  id,
}: Pick<Run, "userId" | "id">): Promise<Run[]> {
  const rows = await db()
    .select()
    .from(runs)
    .where(and(eq(runs.userId, userId), eq(runs.reads, id)))
    .orderBy(asc(runs.createdAt), asc(runs.id));
  return rows.map(toRun);
}

/** Those of them that found something wrong, and said what. One that broke off, or never started, found nothing. */
export const wrongsOf = async (run: Pick<Run, "userId" | "id">) =>
  (await readersOf(run)).filter(
    ({ state, report }) => state === "failed" && report !== undefined,
  );

/** The runs whose merge keeps their plan paused, until the owner says to go on. */
export async function stopping(userId: string): Promise<Run[]> {
  const rows = await db()
    .select()
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        isNotNull(runs.stops),
        isNull(runs.wentOnAt),
      ),
    );
  return rows.map(toRun);
}

/**
 * Ends the pause that a plan's merges keep, without the owner's "Go on": the
 * plan left the queue, so that press would start nothing.
 */
export async function endPauses(userId: string, plan: string, now: Date) {
  await db()
    .update(runs)
    .set({ wentOnAt: now })
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.plan, plan),
        isNotNull(runs.stops),
        isNull(runs.wentOnAt),
      ),
    );
}

/**
 * Which place a run that waits for a worker has, from 1: after all that have
 * one, then starts that may already have been sent, then unadmitted waits.
 * Readers go first among waits of the same kind. Checked right before start.
 */
export async function placeOf(
  { userId, id }: Pick<Run, "userId" | "id">,
  database: Pick<ReturnType<typeof db>, "select"> = db(),
): Promise<number> {
  const [row] = await database
    .select({ count: sql<number>`count(*)::int` })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        or(
          inArray(runs.state, ["works", "handoff"]),
          and(
            eq(runs.state, "waits"),
            or(
              isNotNull(runs.startEnvironment),
              sql`${runs.pendingLaunches} is distinct from 0`,
              and(isNull(runs.cordonedMachines), eq(runs.startDeferred, false)),
              eq(runs.id, id),
            ),
            sql`(${runs.startEnvironment} is null and ${runs.pendingLaunches} is not distinct from 0, ${runs.reads} is null, ${runs.createdAt}, ${runs.id}) <=
                (select start_environment is null and pending_launches is not distinct from 0, reads is null, created_at, id from runs where id = ${id})`,
          ),
        ),
      ),
    );
  return row?.count ?? 0;
}

/** The models that are out of usage, each with when it has some again. */
export async function modelsOut(
  userId: string,
  now: Date,
): Promise<Map<string, Date>> {
  const rows = await db()
    .select({ model: runs.model, backAt: sql<Date>`max(${runs.modelBackAt})` })
    .from(runs)
    .where(and(eq(runs.userId, userId), gt(runs.modelBackAt, now)))
    .groupBy(runs.model);
  return new Map(rows.map(({ model, backAt }) => [model, new Date(backAt)]));
}

/** How many tasks of a plan the queue did, and when the last one was done. */
export interface Done {
  readonly tasks: number;
  readonly lastAt: Date;
}

/** What's done of each plan, by Linear's ID of the project. A plan without a task that's done isn't in it. */
export async function doneByPlan(userId: string): Promise<Map<string, Done>> {
  const rows = await db()
    .select({
      plan: runs.plan,
      tasks: sql<number>`count(distinct ${runs.issueId})::int`,
      lastAt: sql<string>`max(${runs.endedAt})`,
    })
    .from(runs)
    .where(
      and(eq(runs.userId, userId), eq(runs.state, "done"), isNull(runs.reads)),
    )
    .groupBy(runs.plan);
  return new Map(
    rows.map(({ plan, tasks, lastAt }) => [
      plan,
      { tasks, lastAt: new Date(lastAt) },
    ]),
  );
}

const REQUEST = "request ";
export const SENDING = "sending";
const SENDING_REQUEST = `${SENDING} `;
const SEND_LIMIT_MS = 120_000;

/**
 * What a run has in `lastWords` while its worker waits for the owner's answer
 * to a call of its own: the request's ID from Approvals. It only says which
 * run waits, and lets nobody in.
 */
export const waitingFor = (request: string) =>
  `${REQUEST}${request.toLowerCase()}`;

export const sendingRequest = (request: string) =>
  `${SENDING_REQUEST}${request.toLowerCase()}`;

/** After the transport's deadline an abandoned send no longer holds the run. */
export const isSending = (
  { lastWords, heardAt }: Pick<Run, "lastWords" | "heardAt">,
  now: Date,
) =>
  (lastWords === SENDING || lastWords?.startsWith(SENDING_REQUEST)) &&
  heardAt !== null &&
  now.getTime() - heardAt.getTime() < SEND_LIMIT_MS;

/** A wait also keeps the outcome while a look is attempting delivery. */
export const hasRunWaitingFor = (userId: SQLWrapper, request: SQLWrapper) =>
  db()
    .select({ id: runs.id })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        or(
          and(
            eq(runs.state, "asks"),
            sql`lower(${runs.lastWords}) = ${REQUEST} || ${request}::text`,
          ),
          sql`lower(${runs.lastWords}) = ${SENDING_REQUEST} || ${request}::text and ${runs.heardAt} > now() - ${SEND_LIMIT_MS} * interval '1 millisecond'`,
        ),
      ),
    );

/** The request that a run waits for. Undefined for one that asked the owner a question, and for one that doesn't wait. */
export const requestOf = ({
  state,
  lastWords,
}: Pick<Run, "state" | "lastWords">) =>
  state === "asks" && lastWords?.startsWith(REQUEST)
    ? lastWords.slice(REQUEST.length)
    : undefined;

/** An omitted value leaves a column unchecked. Null compares with SQL NULL. */
const isStill = (
  column:
    | typeof runs.lastWords
    | typeof runs.encryptedQuestion
    | typeof runs.answerDecisionId
    | typeof runs.agentId
    | typeof runs.workerRun
    | typeof runs.heardAt
    | typeof runs.toldAt,
  value: string | Date | null | undefined,
) =>
  value === undefined
    ? undefined
    : sql`${column} is not distinct from ${value instanceof Date ? value.toISOString() : value}`;

/** What changes in a run. Its words are sealed here, and null empties them. */
export type RunChange = Partial<
  Omit<
    Row,
    | "id"
    | "userId"
    | "agentId"
    | "session"
    | "workerRun"
    | "fixingAt"
    | (typeof WORDS)[Words]
  >
> & { readonly [What in Exclude<Words, "text">]?: string | null } & {
  /** Claim it in the same update, only if it is unclaimed or already theirs. */
  readonly agentId?: string;
};

export type RunRead = Pick<
  Run,
  | "lastWords"
  | "sealedQuestion"
  | "workerTurn"
  | "toldAt"
  | "agentId"
  | "workerRun"
  | "answerDecisionId"
  | "heardAt"
  | "runPausedAt"
  | "checkpointAskedAt"
  | "checkpointedAt"
  | "resumedAt"
>;

/**
 * Changes a run that's still in one of these states, in one step. False, and
 * nothing changed, when it isn't: then somebody else was faster. With
 * `asRead`, it also still has to match the supplied question, wait, worker
 * identity and worker turn.
 */
export async function changeRun(
  { userId, id }: Pick<Run, "userId" | "id">,
  from: readonly RunState[],
  { question, answer, answerAgent, report, ...change }: RunChange,
  asRead: Partial<RunRead> & { onlyUnsent?: boolean } = {},
  within: Pick<Transaction, "update"> = db(),
): Promise<boolean> {
  const sealed = Object.entries({
    question,
    answer,
    answerAgent,
    report,
  }).flatMap(([what, words]) =>
    words === undefined
      ? []
      : [
          [
            WORDS[what as Words],
            words === null
              ? null
              : seal(key(), labelOf(userId, id, what as Words), words),
          ],
        ],
  );
  const changed = await within
    .update(runs)
    .set({
      ...change,
      ...Object.fromEntries(sealed),
    })
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        inArray(runs.state, [...from]),
        asRead.onlyUnsent
          ? and(
              isNull(runs.endedAt),
              isNull(runs.startEnvironment),
              eq(runs.pendingLaunches, 0),
            )
          : undefined,
        change.agentId
          ? or(isNull(runs.agentId), eq(runs.agentId, change.agentId))
          : undefined,
        isStill(runs.lastWords, asRead.lastWords),
        isStill(runs.encryptedQuestion, asRead.sealedQuestion),
        isStill(runs.agentId, asRead.agentId),
        isStill(runs.workerRun, asRead.workerRun),
        isStill(runs.answerDecisionId, asRead.answerDecisionId),
        isStill(runs.heardAt, asRead.heardAt),
        isStill(runs.toldAt, asRead.toldAt),
        asRead.workerTurn === undefined
          ? undefined
          : asRead.workerTurn === null
            ? isNull(runs.workerTurn)
            : eq(runs.workerTurn, asRead.workerTurn),
        ...(
          [
            "runPausedAt",
            "checkpointAskedAt",
            "checkpointedAt",
            "resumedAt",
          ] as const
        ).map((field) =>
          asRead[field] === null
            ? isNull(runs[field])
            : asRead[field] && eq(runs[field], asRead[field]),
        ),
      ),
    )
    .returning({ id: runs.id });
  return changed.length > 0;
}

/** A worker observation cannot replace a report or a newer observation. */
export const changeObservedRun = (
  run: Pick<Run, "userId" | "id" | "state"> & RunRead,
  change: RunChange,
  within?: Pick<Transaction, "update">,
): Promise<boolean> => changeRun(run, [run.state], change, run, within);

/** Older asks have no source saved. Keep them if a worker reported a question. */
export async function reportedQuestion(
  { userId, id }: Pick<Run, "userId" | "id">,
  since: Date | undefined,
): Promise<boolean> {
  const [reported] = await db()
    .select({ id: activity.id })
    .from(activity)
    .leftJoin(callApprovals, eq(callApprovals.id, activity.approvalId))
    .where(
      and(
        eq(activity.userId, userId),
        eq(activity.tool, "tasks_report"),
        or(
          isNull(activity.errorCode),
          inArray(activity.errorCode, ["unfinished", "upstream", "internal"]),
          and(
            eq(activity.errorCode, "approval_required"),
            or(
              isNull(callApprovals.status),
              notInArray(callApprovals.status, [
                "denied",
                "expired",
                "cancelled",
              ]),
            ),
          ),
        ),
        since && gte(activity.createdAt, since),
        sql`${activity.input}->>'run' = ${id}`,
        sql`${activity.input}->>'is' = 'question'`,
      ),
    )
    .limit(1);
  return reported !== undefined;
}

const unclassifiedQuestion = and(
  eq(runs.state, "asks"),
  or(isNull(runs.workerTurn), sql`${runs.workerTurn}->>'kind' = 'unreported'`),
  or(isNull(runs.lastWords), eq(runs.lastWords, "run-asks")),
);

/**
 * The same, together with what belongs to it: both are saved, or neither is.
 * Whoever changes the run next waits until both are.
 */
export const changeRunWith = (
  run: Pick<Run, "userId" | "id">,
  from: readonly RunState[],
  change: RunChange,
  also: (transaction: Transaction) => Promise<void>,
  asRead?: Partial<RunRead>,
): Promise<boolean> =>
  db().transaction(async (transaction) => {
    const isChanged = await changeRun(run, from, change, asRead, transaction);
    if (isChanged) await also(transaction);
    return isChanged;
  });

/** Keep a handoff or Stop from overtaking a delivery that could resume a worker. */
export async function withWorkingRun<Result>(
  { userId, id, workerRun }: Pick<Run, "userId" | "id" | "workerRun">,
  use: (worker: string) => Promise<Result>,
  state: "works" | "asks" = "works",
  answer?: Pick<Run, "agentId" | "workerTurn">,
  steering = false,
): Promise<Result | undefined> {
  if (!workerRun) return;
  return db().transaction(async (transaction) => {
    const [current] = await transaction
      .select({ id: runs.id })
      .from(runs)
      .where(
        and(
          eq(runs.userId, userId),
          eq(runs.id, id),
          eq(runs.state, state),
          eq(runs.workerRun, workerRun),
          isStill(runs.agentId, answer?.agentId),
          answer?.workerTurn
            ? eq(runs.workerTurn, answer.workerTurn)
            : steering
              ? isNull(runs.workerTurn)
              : undefined,
          steering ? isNull(runs.runPausedAt) : undefined,
          steering ? isNull(runs.checkpointAskedAt) : undefined,
        ),
      )
      .for("update");
    if (current) {
      await ensureWorkerSession({ userId, id, workerRun }, transaction);
      return use(workerRun);
    }
  });
}

/** Publishes a definitive refusal only if no launch may already have gone out. */
export async function failUnsentStart(
  { userId, id }: Pick<Run, "userId" | "id">,
  now: Date,
  report: string,
  returnTask: (issueId: string) => Promise<unknown>,
): Promise<boolean> {
  const run = await findRun(userId, id);
  if (!run || run.reads) return false;
  return endRun(
    run,
    ["waits"],
    { state: "failed", now, more: { report }, onlyUnsent: true },
    () => returnTask(run.issueId),
  );
}

/** Sets a temporary wait only while this run has no outstanding launch. */
export async function deferUnsentStart({
  userId,
  id,
}: Pick<Run, "userId" | "id">) {
  const [run] = await db()
    .update(runs)
    .set({ startDeferred: true, cordonedMachines: null })
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        eq(runs.state, "waits"),
        isNull(runs.endedAt),
        isNull(runs.startEnvironment),
        eq(runs.pendingLaunches, 0),
      ),
    )
    .returning({ id: runs.id });
  return run !== undefined;
}

/** Retires an unnecessary reader, provided no launch can be outstanding. */
export async function stopUnsentReader(
  { userId, id }: Pick<Run, "userId" | "id">,
  now: Date,
) {
  const [reader] = await db()
    .update(runs)
    .set({ state: "stopped", endedAt: now })
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        eq(runs.state, "waits"),
        isNull(runs.endedAt),
        isNotNull(runs.reads),
        isNull(runs.startEnvironment),
        eq(runs.pendingLaunches, 0),
      ),
    )
    .returning({ id: runs.id });
  return reader !== undefined;
}

/** Ends only the reservation that the obsolete reader's thread lookup checked. */
export async function stopReservedReader(
  saved: Run,
  now: Date,
  found?: string,
) {
  const [reader] = await db()
    .update(runs)
    .set({
      state: "stopped",
      endedAt: now,
      pendingLaunches: 0,
      ...(found && {
        session: sql`coalesce(${runs.session}, ${JSON.stringify(sessionOf(found))}::jsonb)`,
      }),
    })
    .where(
      and(
        eq(runs.userId, saved.userId),
        eq(runs.id, saved.id),
        eq(runs.state, "waits"),
        isNull(runs.endedAt),
        saved.startAdmittedAt === null
          ? isNull(runs.startAdmittedAt)
          : eq(runs.startAdmittedAt, saved.startAdmittedAt),
        sql`${runs.startEnvironment} is not distinct from ${saved.startEnvironment}::text`,
        sql`${runs.pendingLaunches} is not distinct from ${saved.pendingLaunches}::integer`,
      ),
    )
    .returning({ id: runs.id });
  return reader !== undefined;
}

/**
 * The owners with a run that has a worker, or waits for one, for a reader,
 * for its merge, for the main branch or for a revert. And those with a run
 * that waits for a request: that one runs out by itself after its time.
 */
function runOwners() {
  return db()
    .select({ userId: runs.userId })
    .from(runs)
    .where(
      and(
        isNull(runs.endedAt),
        or(
          inArray(runs.state, [
            ...([
              "waits",
              "works",
              "handoff",
              "reported",
              "checkpoint",
              "read",
            ] as const),
            ...(["merging", "landing", "merged", "reverting"] as const),
          ]),
          and(eq(runs.state, "asks"), like(runs.lastWords, `${REQUEST}%`)),
          unclassifiedQuestion,
        ),
      ),
    );
}

export async function ownersWithRuns() {
  return [...new Set((await runOwners()).map((row) => row.userId))];
}

/** One snapshot per check, including pauses. The clock only needs the first
 * match. Dispatch reads all owners again under its own scheduling rules. */
export async function ownersDue(firstOnly = false) {
  const waiting = db()
    .select({ userId: tasks.userId })
    .from(tasks)
    .leftJoin(queueSettings, eq(queueSettings.userId, tasks.userId))
    .leftJoin(pauses, eq(pauses.userId, tasks.userId))
    .where(and(isNull(queueSettings.restsSince), isNull(pauses.userId)));
  // Same zero condition as progressOf, without transferring the inventory.
  const report = machineDrains.report;
  const draining = db()
    .select({ userId: machineDrains.userId })
    .from(machineDrains)
    .where(
      and(
        isNull(machineDrains.releasedAt),
        or(
          sql`${report}->>'unavailable' is distinct from 'false'`,
          sql`${report}->'threads' @> '[{"state":"running"}]'::jsonb`,
          sql`${report}->'threads' @> '[{"state":"unresolved"}]'::jsonb`,
        ),
      ),
    );
  const candidates = unionAll(runOwners(), waiting, draining).as("candidates");
  const rows = firstOnly
    ? await db().select().from(candidates).limit(1)
    : await db().selectDistinct().from(candidates);
  return rows.map((row) => row.userId);
}

/** The owners with a yes to a task that isn't done: all of them, or only those whose queue doesn't rest. */
export async function ownersWithAYes(alsoLow: boolean): Promise<string[]> {
  const rows = await db()
    .selectDistinct({ userId: tasks.userId })
    .from(tasks)
    .leftJoin(queueSettings, eq(queueSettings.userId, tasks.userId))
    .where(alsoLow ? undefined : isNull(queueSettings.restsSince));
  return rows.map(({ userId }) => userId);
}

/** Roster metadata for live queue workers, without prompts or run credentials. */
export function activeWorkers(userId: string) {
  return db()
    .select({
      agentId: runs.agentId,
      task: runs.task,
      state: runs.state,
      reviewer: sql<boolean>`${runs.reads} is not null`,
    })
    .from(runs)
    .where(and(eq(runs.userId, userId), isNull(runs.endedAt)))
    .orderBy(asc(runs.createdAt), asc(runs.id));
}

/** Record the intended change before dispatch. Never send a write without an Activity row.
 * For approval-bearing edits, serialize with startPlan and reservation, then commit
 * the withdrawal before Linear can see the request, even if its reply gets lost.
 */
export async function applyTaskEdit(
  userId: string,
  activityId: string,
  audit: object,
  issueId: string | undefined,
  apply: () => Promise<void>,
) {
  await db().transaction(async (tx) => {
    const rows = await tx
      .update(activity)
      .set({
        input: sql`coalesce(${activity.input}::jsonb, '{}'::jsonb) || ${JSON.stringify(audit)}::jsonb`,
      })
      .where(
        and(
          eq(activity.id, activityId),
          eq(activity.userId, userId),
          eq(activity.errorCode, "unfinished"),
        ),
      )
      .returning({ id: activity.id });
    if (!rows.length)
      throw new ToolError(
        "upstream",
        "Could not record this edit in Activity.",
      );
    if (!issueId) return;
    await tx
      .insert(queueSettings)
      .values({ ...START, userId })
      .onConflictDoNothing();
    const [saved] = await tx
      .select()
      .from(queueSettings)
      .where(eq(queueSettings.userId, userId))
      .for("update");
    const pending =
      saved?.taskEdit?.pending.filter((row) => row.until > Date.now()) ?? [];
    if (pending.some((row) => row.issueId === issueId))
      throw new ToolError(
        "invalid_input",
        "This task is already being edited. Read it again before retrying.",
      );
    await tx
      .delete(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.issueId, issueId)));
    if ((await openBuilders(userId, [issueId], tx)).size)
      throw new ToolError(
        "not_allowed",
        "This task already has a worker. Wait for its run to end before changing its instructions.",
      );
    await tx
      .update(queueSettings)
      .set({
        taskEdit: {
          id: activityId,
          pending: [
            ...pending,
            { id: activityId, issueId, until: Date.now() + 6 * 60_000 },
          ],
        },
      })
      .where(eq(queueSettings.userId, userId));
  });
  try {
    await apply();
  } finally {
    if (issueId)
      await changeSettings(userId, ({ taskEdit }) => ({
        taskEdit: {
          id: randomUUID(),
          pending:
            taskEdit?.pending.filter((row) => row.id !== activityId) ?? [],
        },
      }));
  }
}

/** Serialize the stop with reservations and reports. Preserve the exact approval
 * and the complete run row, including any pull request and checkpoint. */
export async function finishKilledRun(
  run: Run,
  disposition: "dequeue" | "requeue",
  release: (tx: Transaction) => Promise<void>,
) {
  const { userId, issueId } = run;
  return db().transaction(async (tx) => {
    const [saved] = await tx
      .select()
      .from(queueSettings)
      .where(eq(queueSettings.userId, userId))
      .for("update");
    if (
      !saved ||
      run.reads ||
      run.endedAt ||
      !(await changeObservedRun(
        run,
        { state: "stopped", endedAt: new Date() },
        tx,
      ))
    )
      return false;
    if (disposition === "dequeue") {
      await tx
        .update(queueSettings)
        .set({
          dispatchOrder: saved.dispatchOrder?.filter((id) => id !== issueId),
          dequeued: [...new Set([...(saved?.dequeued ?? []), issueId])],
          restsSince: null,
        })
        .where(eq(queueSettings.userId, userId));
    }
    await release(tx);
    return true;
  });
}
