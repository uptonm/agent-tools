import { seal, unseal } from "@agent-tools/internal";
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
  or,
  sql,
} from "drizzle-orm";
import { settings } from "../server/settings";
import type { Transaction } from "./agents";
import { db } from "./client";
import {
  type Picked,
  queueSettings,
  type RunState,
  runs,
  type Stops,
  tasks,
} from "./schema/queue";

export type { Picked, RunState, Stops, Transaction };

export interface Settings {
  readonly workers: number;
  readonly models: readonly string[];
  readonly efforts: Readonly<Record<string, string>>;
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

/** The owner's yes for one task. */
export type Approved = Omit<typeof tasks.$inferSelect, "id" | "userId">;

/** Every yes of this owner, by Linear's ID of the issue. */
export async function approvals(
  userId: string,
): Promise<Map<string, Approved>> {
  const rows = await db().select().from(tasks).where(eq(tasks.userId, userId));
  return new Map(rows.map((row) => [row.issueId, row]));
}

/** The text that a yes is for. */
type Text = Pick<Approved, "issueId" | "version" | "plan">;

/** Saves a yes for each of these texts, all or none. A newer one replaces the one before. */
export async function approve(
  userId: string,
  texts: readonly Text[],
  approvedAt: Date,
  addedByRunId: string | null = null,
  within: Pick<ReturnType<typeof db>, "insert"> = db(),
): Promise<void> {
  if (texts.length === 0) return;
  const said = { approvedAt, addedByRunId };
  await within
    .insert(tasks)
    .values(texts.map((text) => ({ ...text, ...said, userId })))
    .onConflictDoUpdate({
      target: [tasks.userId, tasks.issueId],
      set: {
        ...said,
        version: sql`excluded.version`,
        plan: sql`excluded.plan`,
      },
    });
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
    if (!inQueue) {
      await transaction
        .update(queueSettings)
        .set({ projects: [...saved.projects, picked] })
        .where(eq(queueSettings.userId, userId));
    }
    await approve(userId, texts, approvedAt, null, transaction);
    return true;
  });
}

/** Takes every yes of a plan back: the owner took it out of the queue. */
export async function takeBackPlan(userId: string, plan: string) {
  await db()
    .delete(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.plan, plan)));
}

/**
 * Takes a plan out of the queue because it's finished, with every yes that's
 * left of it, as when the owner takes it out. False, and nothing changed, when
 * it isn't in the queue any more, or a yes for it came since `since`: then
 * there's something new to do. The settings' row is held, as a yes that
 * starts a plan holds it, so one of the two sees what the other did.
 */
export async function leavePlan(
  userId: string,
  plan: string,
  since: Date,
): Promise<boolean> {
  return db().transaction(async (transaction) => {
    const [saved] = await transaction
      .select()
      .from(queueSettings)
      .where(eq(queueSettings.userId, userId))
      .for("update");
    if (!saved?.projects.some(({ id }) => id === plan)) return false;
    const ofPlan = and(eq(tasks.userId, userId), eq(tasks.plan, plan));
    const [fresh] = await transaction
      .select({ issueId: tasks.issueId })
      .from(tasks)
      .where(and(ofPlan, gte(tasks.approvedAt, since)))
      .limit(1);
    if (fresh) return false;
    await transaction
      .update(queueSettings)
      .set({ projects: saved.projects.filter(({ id }) => id !== plan) })
      .where(eq(queueSettings.userId, userId));
    await transaction.delete(tasks).where(ofPlan);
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
  report: "encryptedReport",
} as const;
type Words = keyof typeof WORDS;

/** Whose run it is, is part of the seal: words that were moved to another row don't open. */
const labelOf = (userId: string, id: string, what: Words) =>
  `${userId}/run/${id}/${what}`;

type Row = typeof runs.$inferSelect;

function toRun(row: Row) {
  const { encryptedText, encryptedQuestion, encryptedAnswer, ...rest } = row;
  const { encryptedReport, ...plain } = rest;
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
    report: open("report", encryptedReport),
  };
}

export type Run = ReturnType<typeof toRun>;

/** What a new run starts with. Its ID is made first, because its text names it. The rest is a reader's. */
export type NewRun = Pick<
  Run,
  "id" | "issueId" | "task" | "plan" | "attempt" | "model" | "text" | "version"
> &
  Partial<
    Pick<Run, "reads" | "commit" | "pullRequest" | "startedAt" | "addedBy">
  >;

/** Saves a run before its worker starts. False, and nothing saved, when the task has a run that isn't over, or that run a reader. */
export async function addRun(
  userId: string,
  { text, ...run }: NewRun,
): Promise<boolean> {
  const encryptedText = seal(key(), labelOf(userId, run.id, "text"), text);
  const added = await db()
    .insert(runs)
    .values({
      ...run,
      userId,
      state: "waits",
      encryptedText,
      pendingLaunches: 0,
    })
    .onConflictDoNothing()
    .returning({ id: runs.id });
  return added.length > 0;
}

/** Takes a run away that never had a worker, because Linear didn't let it start. */
export async function removeRun({ userId, id }: Pick<Run, "userId" | "id">) {
  await db()
    .delete(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        eq(runs.state, "waits"),
        isNull(runs.startedAt),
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

/** Saves the first agent that names a run that can still hear from its worker. */
export async function claimRun(
  userId: string,
  id: string,
  agentId: string,
): Promise<Run | undefined> {
  if (!UUID.test(id)) return undefined;
  const [row] = await db()
    .update(runs)
    .set({ agentId })
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        isNull(runs.agentId),
        inArray(runs.state, ["waits", "works", "asks"]),
      ),
    )
    .returning();
  return row && toRun(row);
}

/** The runs that aren't over, the oldest first, and then those that ended since `since`. */
export async function listRuns(userId: string, since: Date): Promise<Run[]> {
  const rows = await db()
    .select()
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        or(isNull(runs.endedAt), gt(runs.endedAt, since)),
      ),
    )
    .orderBy(asc(runs.createdAt), asc(runs.id));
  return rows.map(toRun);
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
          eq(runs.state, "works"),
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

/**
 * What a run has in `lastWords` while its worker waits for the owner's answer
 * to a call of its own: the request's ID from Approvals. It only says which
 * run waits, and lets nobody in.
 */
export const waitingFor = (request: string) => `${REQUEST}${request}`;

/** The request that a run waits for. Undefined for one that asked the owner a question, and for one that doesn't wait. */
export const requestOf = ({
  state,
  lastWords,
}: Pick<Run, "state" | "lastWords">) =>
  state === "asks" && lastWords?.startsWith(REQUEST)
    ? lastWords.slice(REQUEST.length)
    : undefined;

/** Nothing is asked of a column whose words aren't given. Null is a value here. */
const isStill = (
  column: typeof runs.lastWords | typeof runs.encryptedQuestion,
  words: string | null | undefined,
) =>
  words === undefined
    ? undefined
    : sql`${column} is not distinct from ${words}::text`;

/** What changes in a run. Its words are sealed here, and null empties them. */
export type RunChange = Partial<
  Omit<Row, "id" | "userId" | "agentId" | (typeof WORDS)[Words]>
> & { readonly [What in Exclude<Words, "text">]?: string | null };

/**
 * Changes a run that's still in one of these states, in one step. False, and
 * nothing changed, when it isn't: then somebody else was faster. With
 * `asRead`, it also still has to have what it had when it was read: the
 * question, the request that it waits for, or when the owner heard about it.
 */
export async function changeRun(
  { userId, id }: Pick<Run, "userId" | "id">,
  from: readonly RunState[],
  { question, answer, report, ...change }: RunChange,
  asRead: Partial<Pick<Run, "lastWords" | "sealedQuestion" | "toldAt">> = {},
  within: Pick<Transaction, "update"> = db(),
): Promise<boolean> {
  const sealed = Object.entries({ question, answer, report }).flatMap(
    ([what, words]) =>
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
    .set({ ...change, ...Object.fromEntries(sealed) })
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.id, id),
        inArray(runs.state, [...from]),
        isStill(runs.lastWords, asRead.lastWords),
        isStill(runs.encryptedQuestion, asRead.sealedQuestion),
        asRead.toldAt === null
          ? isNull(runs.toldAt)
          : asRead.toldAt && eq(runs.toldAt, asRead.toldAt),
      ),
    )
    .returning({ id: runs.id });
  return changed.length > 0;
}

/**
 * The same, together with what belongs to it: both are saved, or neither is.
 * Whoever changes the run next waits until both are.
 */
export const changeRunWith = (
  run: Pick<Run, "userId" | "id">,
  from: readonly RunState[],
  change: RunChange,
  also: (transaction: Transaction) => Promise<void>,
): Promise<boolean> =>
  db().transaction(async (transaction) => {
    const isChanged = await changeRun(
      run,
      from,
      change,
      undefined,
      transaction,
    );
    if (isChanged) await also(transaction);
    return isChanged;
  });

/** Publishes a definitive refusal only if no launch may already have gone out. */
export async function failUnsentStart(
  { userId, id }: Pick<Run, "userId" | "id">,
  now: Date,
  report: string,
  returnTask: (issueId: string) => Promise<unknown>,
): Promise<boolean> {
  return db().transaction(async (transaction) => {
    const [run] = await transaction
      .select({ issueId: runs.issueId })
      .from(runs)
      .where(
        and(
          eq(runs.userId, userId),
          eq(runs.id, id),
          eq(runs.state, "waits"),
          isNull(runs.endedAt),
          isNull(runs.reads),
          isNull(runs.startEnvironment),
          eq(runs.pendingLaunches, 0),
        ),
      )
      .for("update");
    if (!run) return false;
    await returnTask(run.issueId);
    const [yes] = await transaction
      .select({ at: tasks.approvedAt })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.issueId, run.issueId)));
    const endedAt = yes && yes.at > now ? yes.at : now;
    return changeRun(
      { userId, id },
      ["waits"],
      { state: "failed", endedAt, report },
      undefined,
      transaction,
    );
  });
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
export async function stopReservedReader(saved: Run, now: Date) {
  const [reader] = await db()
    .update(runs)
    .set({ state: "stopped", endedAt: now, pendingLaunches: 0 })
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
export async function ownersWithRuns(): Promise<string[]> {
  const rows = await db()
    .selectDistinct({ userId: runs.userId })
    .from(runs)
    .where(
      or(
        inArray(runs.state, [
          ...(["waits", "works", "read"] as const),
          ...(["merging", "landing", "merged", "reverting"] as const),
        ]),
        and(eq(runs.state, "asks"), like(runs.lastWords, `${REQUEST}%`)),
      ),
    );
  return rows.map(({ userId }) => userId);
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
