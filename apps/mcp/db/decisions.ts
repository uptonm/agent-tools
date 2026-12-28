import { randomUUID } from "node:crypto";
import { seal, ToolError, unseal } from "@agent-tools/internal";
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { settings } from "../server/settings";
import { traceOf } from "../server/trace";
import { type AgentIdentity, agentIdentity } from "./agent-profiles";
import type { SaveDelegation } from "./approval-answers";
import { statusNow } from "./approvals";
import { db } from "./client";
import { hasRunWaitingFor } from "./queue";
import { agents, pauses } from "./schema/agents";
import { approvalAnswers } from "./schema/approval-answers";
import { approvals } from "./schema/approvals";
import {
  type AnswerKind,
  type AskedBy,
  type DecisionStatus,
  decisions,
} from "./schema/decisions";
import { machines } from "./schema/machines";
import { messagesToOwner } from "./schema/messages";
import { type NotificationReason, notifications } from "./schema/notifications";
import { queueSettings, runs, tasks } from "./schema/queue";
import { suggestions } from "./schema/suggestions";

/** How long one that's over stays in the list. As long as a request, and the activity log. */
const DAYS_LISTED = 30;

export async function withdrawnIds(userId: string, ids: string[]) {
  if (!ids.length) return new Map<string, boolean>();
  const rows = await db()
    .select({ id: decisions.id, successor: decisions.supersededBy })
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, userId),
        inArray(decisions.id, ids),
        eq(decisions.status, "withdrawn"),
      ),
    );
  return new Map(rows.map((row) => [row.id, row.successor !== null]));
}
const DAY_MS = 24 * 60 * 60_000;

/** Which requests have an actual reply, without reading the words or choices. */
export async function answeredDecisionIds(
  userId: string,
  ids: string[],
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db()
    .select({ id: decisions.id })
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, userId),
        inArray(decisions.id, ids),
        inArray(decisions.answer, ["yes", "no", "choice"]),
      ),
    );
  return new Set(rows.map(({ id }) => id));
}

/** Only the lifecycle of a request, without reading its words or choices. */
export async function readDecisionState(userId: string, id: string) {
  const [row] = await db()
    .select({
      status: decisions.status,
      successor: decisions.supersededBy,
      endsAt: decisions.endsAt,
      answer: decisions.answer,
    })
    .from(decisions)
    .where(and(eq(decisions.userId, userId), eq(decisions.id, id)));
  return row;
}

const waitingDecision = and(
  eq(decisions.status, "waiting"),
  or(isNull(decisions.endsAt), sql`${decisions.endsAt} > now()`),
);

/** Both kinds of request share the Approvals page. */
export async function notificationRequestExists(
  userId: string,
  id: string,
  { waiting = false } = {},
) {
  const [requests, choices] = await Promise.all([
    db()
      .select({ id: approvals.id })
      .from(approvals)
      .where(
        and(
          eq(approvals.userId, userId),
          eq(approvals.id, id),
          waiting ? eq(statusNow, "waiting") : undefined,
        ),
      ),
    db()
      .select({ id: decisions.id })
      .from(decisions)
      .where(
        and(
          eq(decisions.userId, userId),
          eq(decisions.id, id),
          waiting ? waitingDecision : undefined,
        ),
      ),
  ]);
  return requests.length > 0 || choices.length > 0;
}

/** Only the newest still-waiting request of a burst sends, including across app instances. */
export async function latestNotification(
  userId: string,
  reason: NotificationReason,
) {
  const [row] = await db()
    .select({
      id: notifications.id,
      count: sql<number>`count(*) over ()`.mapWith(Number),
    })
    .from(notifications)
    .leftJoin(
      approvals,
      and(
        eq(approvals.userId, userId),
        eq(approvals.id, notifications.requestId),
      ),
    )
    .leftJoin(
      decisions,
      and(
        eq(decisions.userId, userId),
        eq(decisions.id, notifications.requestId),
      ),
    )
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.reason, reason),
        or(eq(statusNow, "waiting"), waitingDecision),
        sql`${notifications.createdAt} > now() - interval '1 minute'`,
      ),
    )
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(1);
  return row;
}

/** For whoever saves something together with a decision. */
export type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

type Row = typeof decisions.$inferSelect;

/** What the owner said, with their sentence or their choice. */
export interface SavedAnswer {
  readonly answer: AnswerKind;
  readonly words?: string | undefined;
  /** Which version of it they were shown. Undefined when nobody answered. */
  readonly version?: string | undefined;
  /** A snapshot for kinds that keep what the owner saw. */
  readonly context?: unknown;
}

/** Why something didn't work, for the owner. */
export interface Problem {
  readonly text: string;
  /** Agent Tools' own words, with nobody else's in them. Otherwise the page puts them in a box. */
  readonly isOurs: boolean;
  /** Its kind said that it doesn't help to try again. After anything else, the answer may even have worked. */
  readonly isFinal?: boolean;
}

/** How an answer ended, if its kind had something to say about that. */
export interface Withdrawal {
  supersededBy?: string;
  reason: string;
  seen: string;
  actor?: {
    agentId: string;
    name: string;
    returnsTo: string;
    delegated: boolean;
    approvedRequest?: string | undefined;
  };
}
export interface SavedEnding {
  readonly withdrawal?: Withdrawal;
  readonly line: string;
  readonly link?: string | undefined;
}

export interface Decision {
  readonly id: string;
  readonly userId: string;
  readonly kind: string;
  readonly about: string;
  readonly title: string;
  readonly status: DecisionStatus;
  readonly saved: SavedAnswer | undefined;
  readonly tries: number;
  readonly nextTryAt: Date | undefined;
  /** Why the last try didn't work. */
  readonly problem: Problem | undefined;
  /** Only once it's done. */
  readonly ending: SavedEnding | undefined;
  readonly endsAt: Date | undefined;
  /** Undefined when nobody noted that. */
  readonly askedBy: AskedBy | undefined;
  /** An encrypted snapshot kept for the owner's history. */
  readonly context?: unknown;
  readonly createdAt: Date;
  readonly changedAt: Date;
  /** See `Unreadable`. */
  readonly isUnreadable?: never;
}

type Sealed = "title" | "words" | "version" | "problem" | "ending" | "context";

/**
 * One that doesn't open any more, such as after a change by hand. Nobody knows
 * what it's about then: that's part of the seal. So it has nothing but where it
 * is, and since when.
 */
export interface Unreadable
  extends Pick<
    Decision,
    "id" | "userId" | "kind" | "status" | "createdAt" | "endsAt"
  > {
  readonly isUnreadable: true;
}

/** What it's about is part of it, so a row that somebody changed doesn't open. */
const labelOf = (
  { userId, id, kind, about }: Pick<Row, "userId" | "id" | "kind" | "about">,
  what: Sealed,
) => `${userId}/decision/${id}/${kind}/${about}/${what}`;

const key = () => settings().KEY_ENCRYPTION_KEY;

function openRow(row: Row): Decision {
  const open = (what: Sealed, sealed: string | null) =>
    sealed === null ? undefined : unseal(key(), labelOf(row, what), sealed);
  const { id, userId, kind, about, status, tries, createdAt, changedAt } = row;
  const problem = open("problem", row.encryptedProblem);
  const ending = open("ending", row.encryptedEnding);
  const context = open("context", row.encryptedContext);
  return {
    id,
    userId,
    kind,
    about,
    status,
    tries,
    createdAt,
    changedAt,
    title: open("title", row.encryptedTitle) ?? "",
    saved: row.answer
      ? {
          answer: row.answer,
          words: open("words", row.encryptedWords),
          version: open("version", row.encryptedVersion),
        }
      : undefined,
    nextTryAt: row.nextTryAt ?? undefined,
    problem: problem === undefined ? undefined : JSON.parse(problem),
    ending: ending === undefined ? undefined : JSON.parse(ending),
    endsAt: row.endsAt ?? undefined,
    askedBy: row.askedBy ?? undefined,
    ...(context !== undefined && { context: JSON.parse(context) }),
  };
}

/** Saves an update in history and, when identified, closes its old waiting row. */
export async function recordDecision(
  userId: string,
  {
    kind,
    about,
    title,
    context,
    replaces,
    acceptedVersion,
  }: {
    kind: string;
    about: string;
    title: string;
    context: unknown;
    replaces?: string | undefined;
    acceptedVersion?: string | undefined;
  },
  save: (transaction: Transaction, id: string) => Promise<boolean>,
): Promise<string | undefined> {
  const replaced = new Error("The waiting decision changed.");
  return db()
    .transaction(async (transaction) => {
      const waiting =
        replaces === undefined
          ? undefined
          : (
              await transaction
                .select()
                .from(decisions)
                .where(
                  and(
                    eq(decisions.userId, userId),
                    eq(decisions.kind, replaces),
                    eq(decisions.about, about),
                    eq(decisions.status, "waiting"),
                  ),
                )
            )[0];
      if (replaces !== undefined && !waiting) return undefined;
      const row = { id: waiting?.id ?? randomUUID(), userId, kind, about };
      if (!(await save(transaction, row.id))) return undefined;
      const update = {
        kind,
        status:
          acceptedVersion === undefined
            ? ("recorded" as const)
            : ("done" as const),
        ...(acceptedVersion !== undefined && {
          answer: "yes" as const,
          encryptedVersion: seal(
            key(),
            labelOf(row, "version"),
            acceptedVersion,
          ),
        }),
        encryptedTitle: seal(key(), labelOf(row, "title"), title),
        encryptedContext: seal(
          key(),
          labelOf(row, "context"),
          JSON.stringify(context),
        ),
      };
      if (waiting) {
        // The module's row is changed first, in the same order as when a new question replaces it.
        const [changed] = await transaction
          .update(decisions)
          .set({ ...update, changedAt: sql`now()` })
          .where(
            and(
              one(userId, waiting.id),
              eq(decisions.kind, waiting.kind),
              eq(decisions.status, "waiting"),
            ),
          )
          .returning({ id: decisions.id });
        if (!changed) throw replaced;
      } else {
        await transaction.insert(decisions).values({ ...row, ...update });
      }
      return row.id;
    })
    .catch((error) => {
      if (error === replaced) return undefined;
      throw error;
    });
}

/** When the last answer for this run finished. */
export async function lastAnswerAt(
  userId: string,
  about: string,
  kinds: string[],
): Promise<Date | undefined> {
  const [last] = await db()
    .select({ at: decisions.changedAt })
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, userId),
        eq(decisions.about, about),
        inArray(decisions.kind, kinds),
        eq(decisions.status, "done"),
        isNotNull(decisions.answer),
      ),
    )
    .orderBy(desc(decisions.changedAt))
    .limit(1);
  return last?.at;
}

/** Opens it if it can be read. One that can't doesn't stop the others. */
function tryRow(row: Row): Decision | Unreadable {
  try {
    return openRow(row);
  } catch (error) {
    const { id, userId, kind, status, createdAt, endsAt } = row;
    console.error(`A ${kind} can't be read, ${id}: ${traceOf(error)}`);
    return {
      ...{ id, userId, kind, status, createdAt },
      endsAt: endsAt ?? undefined,
      isUnreadable: true,
    };
  }
}

const one = (userId: string, id: string) =>
  and(eq(decisions.id, id), eq(decisions.userId, userId));

/** What's deleted once it's over. */
const OVER = {
  encryptedWords: null,
  encryptedVersion: null,
  encryptedProblem: null,
  nextTryAt: null,
};

/** Its time is over, so nobody can answer it any more. `clock` may not have noted that yet. */
const isOver = (now: Date) =>
  and(eq(decisions.status, "waiting"), lte(decisions.endsAt, now));

/** What becomes of it then. Carrying that out is for `clock`, as with any answer. */
const unanswered = (now: Date) =>
  ({
    status: "answered",
    answer: "late",
    nextTryAt: now,
    changedAt: sql`now()`,
  }) as const;

/** What's saved of a new decision. */
interface ToSave {
  readonly kind: string;
  readonly about: string;
  readonly title: string;
  readonly endsAt?: Date | undefined;
  readonly askedBy?: AskedBy | undefined;
  readonly context?: unknown;
  readonly supersedes?: string;
}

/**
 * Saves a decision, or finds the one about the same thing that still waits for
 * an answer. `save` runs in the same transaction, and only for a new one.
 */
export const saveDecision = (
  userId: string,
  decision: ToSave,
  save?: (transaction: Transaction, id: string) => Promise<void>,
): Promise<{ id: string; isNew: boolean }> =>
  db().transaction(async (transaction) => {
    const saved = await saveDecisionIn(transaction, userId, decision);
    if (saved.isNew) await save?.(transaction, saved.id);
    return saved;
  });

/** The same, as a part of somebody else's transaction. */
export async function saveDecisionIn(
  transaction: Transaction,
  userId: string,
  { kind, about, title, endsAt, askedBy, context, supersedes }: ToSave,
  id = randomUUID(),
): Promise<{ id: string; isNew: boolean }> {
  const row = { id, userId, kind, about };
  const encryptedTitle = seal(key(), labelOf(row, "title"), title);
  const encryptedContext =
    context === undefined
      ? null
      : seal(key(), labelOf(row, "context"), JSON.stringify(context));
  const isSame = and(
    eq(decisions.userId, userId),
    eq(decisions.kind, kind),
    eq(decisions.about, about),
    eq(decisions.status, "waiting"),
  );
  const now = new Date();
  await transaction
    .update(decisions)
    .set(unanswered(now))
    .where(and(isSame, isOver(now)));
  // The other one can be answered between these two steps. Then the next turn saves this one.
  for (;;) {
    const [saved] = await transaction
      .insert(decisions)
      .values({
        ...{
          ...row,
          encryptedTitle,
          encryptedContext,
          supersedes: supersedes ?? null,
          askedBy: askedBy ?? null,
        },
        endsAt: endsAt ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: decisions.id });
    if (saved) return { id: saved.id, isNew: true };
    const [same] = await transaction
      .select({ id: decisions.id })
      .from(decisions)
      .where(isSame);
    if (same) return { id: same.id, isNew: false };
  }
}

/**
 * Whether the owner still has a decision about this in front of them, or one
 * that isn't over: it waits, its answer isn't carried out yet, or it got stuck.
 */
export async function hasUnfinished(
  userId: string,
  kind: string,
  about: string,
): Promise<boolean> {
  const count = await db().$count(
    decisions,
    and(
      eq(decisions.userId, userId),
      eq(decisions.kind, kind),
      eq(decisions.about, about),
      inArray(decisions.status, ["waiting", "answered", "stuck"]),
    ),
  );
  return count > 0;
}

/** Stable IDs with a decision awaiting a press, including during queue pickup. */
export async function waitingAbout(
  userId: string,
  kind: string,
  within: Pick<Transaction, "select"> = db(),
  about?: string,
) {
  const rows = await within
    .select({ about: decisions.about })
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, userId),
        eq(decisions.kind, kind),
        eq(decisions.status, "waiting"),
        about === undefined ? undefined : eq(decisions.about, about),
      ),
    );
  return new Set(rows.map((row) => row.about));
}

/** Ends an open decision because there's nothing left to decide. One that's being carried out goes on. */
export async function withdrawDecision(
  userId: string,
  kind: string,
  about: string,
  database: Pick<Transaction, "update"> = db(),
): Promise<void> {
  await database
    .update(decisions)
    .set({ status: "gone", ...OVER, changedAt: sql`now()` })
    .where(
      and(
        eq(decisions.userId, userId),
        eq(decisions.kind, kind),
        eq(decisions.about, about),
        inArray(decisions.status, ["waiting", "stuck"]),
      ),
    );
}

/** The same for every open decision of a kind whose `about` begins like this, such as an ID and a space. */
export async function withdrawDecisionsFrom(
  userId: string,
  kind: string,
  begins: string,
): Promise<void> {
  await db()
    .update(decisions)
    .set({ status: "gone", ...OVER, changedAt: sql`now()` })
    .where(
      and(
        eq(decisions.userId, userId),
        eq(decisions.kind, kind),
        sql`starts_with(${decisions.about}, ${begins})`,
        inArray(decisions.status, ["waiting", "stuck"]),
      ),
    );
}

/** The same for every one whose `about` ends like this, such as a space and an address. */
export async function withdrawDecisionsTo(
  userId: string,
  kind: string,
  ends: string,
): Promise<void> {
  await db()
    .update(decisions)
    .set({ status: "gone", ...OVER, changedAt: sql`now()` })
    .where(
      and(
        eq(decisions.userId, userId),
        eq(decisions.kind, kind),
        sql`lower(right(${decisions.about}, ${ends.length})) = ${ends.toLowerCase()}`,
        inArray(decisions.status, ["waiting", "stuck"]),
      ),
    );
}

async function readRow(userId: string, id: string): Promise<Row | undefined> {
  // It can come from a page or an address. The database only takes a real ID.
  if (!z.uuid().safeParse(id).success) return undefined;
  const [row] = await db().select().from(decisions).where(one(userId, id));
  return row;
}

/** What an agent or a machine of this user calls itself, also once it's disconnected. Only an agent has an address. */
export async function readAsker(
  userId: string,
  by: Exclude<AskedBy, { isOwner: true }>,
): Promise<(Pick<AgentIdentity, "name"> & Partial<AgentIdentity>) | undefined> {
  if ("agentId" in by) {
    return agentIdentity(userId, by.agentId);
  }
  const [machine] = await db()
    .select({ name: machines.name })
    .from(machines)
    .where(and(eq(machines.id, by.machineId), eq(machines.userId, userId)));
  return machine;
}

/** Sender IDs for messages whose decisions predate recorded askers. */
export async function decisionMessageSenders(userId: string, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await db()
    .select({ id: messagesToOwner.id, agentId: messagesToOwner.agentId })
    .from(messagesToOwner)
    .where(
      and(eq(messagesToOwner.userId, userId), inArray(messagesToOwner.id, ids)),
    );
  return new Map(rows.map(({ id, agentId }) => [id, agentId]));
}

/** Suggestion IDs are in older snapshots, even when only a name was shown. */
export async function decisionSuggestionSenders(userId: string, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await db()
    .select({ id: suggestions.id, agentId: suggestions.agentId })
    .from(suggestions)
    .where(and(eq(suggestions.userId, userId), inArray(suggestions.id, ids)));
  return new Map(rows.map(({ id, agentId }) => [id, agentId]));
}

export async function decisionRunWorkers(userId: string, ids: string[]) {
  if (!ids.length) return new Map<string, string | null>();
  const rows = await db()
    .select({ id: runs.id, agentId: runs.agentId })
    .from(runs)
    .where(and(eq(runs.userId, userId), inArray(runs.id, ids)));
  return new Map(rows.map(({ id, agentId }) => [id, agentId]));
}

/** Throws when it can't be read. */
export async function readDecision(
  userId: string,
  id: string,
): Promise<Decision | undefined> {
  const row = await readRow(userId, id);
  return row && openRow(row);
}

/** The same, for what has something to say about one that can't be read. */
export async function readIfPossible(
  userId: string,
  id: string,
): Promise<Decision | Unreadable | undefined> {
  const row = await readRow(userId, id);
  return row && tryRow(row);
}

/** The decision for a saved request of a part that uses its own request ID. */
export async function decisionIdAbout(
  userId: string,
  kind: string,
  about: string,
) {
  const [row] = await db()
    .select({ id: decisions.id })
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, userId),
        eq(decisions.kind, kind),
        eq(decisions.about, about),
      ),
    )
    .orderBy(desc(decisions.createdAt))
    .limit(1);
  return row?.id;
}

/** Read all matching decisions in one query, including prior builders and reviewers.
 * Plan decisions name a project with an optional space and repo. The caller
 * must check membership in the saved plan before showing one on a task. */
export async function taskDecisions(
  userId: string,
  issueId: string,
  projectId: string | null | undefined,
  kinds: { run: string[]; issue: string[]; plan: string },
) {
  const matchingRuns = db()
    .select({ id: sql<string>`${runs.id}::text` })
    .from(runs)
    .where(and(eq(runs.userId, userId), eq(runs.issueId, issueId)));
  const rows = await db()
    .select()
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, userId),
        or(
          and(
            inArray(decisions.kind, kinds.run),
            inArray(decisions.about, matchingRuns),
          ),
          and(
            inArray(decisions.kind, kinds.issue),
            eq(decisions.about, issueId),
          ),
          projectId
            ? and(
                eq(decisions.kind, kinds.plan),
                sql`split_part(${decisions.about}, ' ', 1) = ${projectId}`,
              )
            : undefined,
        ),
      ),
    )
    .orderBy(desc(decisions.createdAt), desc(decisions.id));
  return rows.map(tryRow);
}

/** With these statuses and of these kinds, newest first. */
export async function listDecisions(
  userId: string,
  kinds: string[],
  statuses: DecisionStatus[],
  changedSince?: Date,
  most?: number,
): Promise<(Decision | Unreadable)[]> {
  const query = db()
    .select()
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, userId),
        inArray(decisions.kind, kinds),
        inArray(decisions.status, statuses),
        changedSince && gt(decisions.changedAt, changedSince),
      ),
    )
    .orderBy(
      desc(
        statuses.includes("withdrawn")
          ? decisions.changedAt
          : decisions.createdAt,
      ),
    );
  const rows = await (most === undefined ? query : query.limit(most));
  return rows.map(tryRow);
}

/** Recently expired decisions whose deadline passed before the clock saved it. */
export async function listPastDeadline(
  userId: string,
  kinds: string[],
  since: Date,
) {
  const rows = await db()
    .select()
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, userId),
        inArray(decisions.kind, kinds),
        eq(decisions.status, "waiting"),
        gt(decisions.endsAt, since),
        lte(decisions.endsAt, new Date()),
      ),
    );
  return rows.map(tryRow);
}

/** How many need the owner: they still wait for an answer, or can't be carried out. */
export const countOpen = (
  userId: string,
  kinds: string[],
  now: Date,
): Promise<number> =>
  db().$count(
    decisions,
    and(
      eq(decisions.userId, userId),
      inArray(decisions.kind, kinds),
      or(
        eq(decisions.status, "stuck"),
        and(
          eq(decisions.status, "waiting"),
          or(isNull(decisions.endsAt), gt(decisions.endsAt, now)),
        ),
      ),
    ),
  );

/** What's kept of an answer until it's carried out. */
function sealAnswer(decision: Decision, { words, version }: SavedAnswer) {
  const sealed = (what: Sealed, text: string | undefined) =>
    text === undefined ? null : seal(key(), labelOf(decision, what), text);
  return {
    encryptedWords: sealed("words", words),
    encryptedVersion: sealed("version", version),
  };
}

/** Moves a decision on if it still has one of these statuses. False when somebody else was first. */
async function move(
  { userId, id }: Pick<Decision, "userId" | "id">,
  from: DecisionStatus | DecisionStatus[],
  change: Partial<Row>,
  condition?: SQL,
  database: Pick<ReturnType<typeof db>, "update"> = db(),
): Promise<boolean> {
  const moved = await database
    .update(decisions)
    .set({ ...change, changedAt: sql`now()` })
    .where(
      and(one(userId, id), inArray(decisions.status, [from].flat()), condition),
    )
    .returning({ id: decisions.id });
  return moved.length > 0;
}

/** Notes that nobody answered in time. False when the owner did after all. */
export async function endUnanswered(
  { userId, id }: Decision,
  now: Date,
): Promise<boolean> {
  const ended = await db()
    .update(decisions)
    .set(unanswered(now))
    .where(and(one(userId, id), isOver(now)))
    .returning({ id: decisions.id });
  return ended.length > 0;
}

// Plan presses are immutable while waiting. Their live Linear version is
// checked immediately before this claim. An answer claims the same row.
export async function withdrawPlan(
  decision: Decision,
  shown: unknown,
  withdrawal: Withdrawal,
  check?: SaveDelegation,
  replacement?: { id: ReturnType<typeof randomUUID>; context: unknown },
) {
  if (decision.kind !== "start-plan") return false;
  return retireDecision(
    decision,
    shown,
    withdrawal,
    check,
    replacement && {
      ...replacement,
      kind: decision.kind,
      about: decision.about,
      title: decision.title,
      askedBy: decision.askedBy,
    },
  );
}

/** Retires the exact waiting decision and saves any successor in the same transaction. */
export async function retireDecision(
  decision: Decision,
  shown: unknown,
  withdrawal: Withdrawal,
  check?: SaveDelegation,
  replacement?: ToSave & { id: ReturnType<typeof randomUUID> },
  alongside?: (transaction: Transaction) => Promise<void>,
) {
  return db().transaction(async (transaction) => {
    if (check) await check(transaction);
    const moved = await move(
      decision,
      "waiting",
      {
        status: "withdrawn",
        supersededBy: replacement?.id ?? null,
        encryptedContext: seal(
          key(),
          labelOf(decision, "context"),
          JSON.stringify(shown),
        ),
        encryptedEnding: seal(
          key(),
          labelOf(decision, "ending"),
          JSON.stringify({
            line: replacement ? "Superseded" : "Withdrawn",
            withdrawal: { ...withdrawal, supersededBy: replacement?.id },
          }),
        ),
      },
      and(
        eq(decisions.kind, decision.kind),
        eq(decisions.about, decision.about),
        withdrawal.actor && decision.askedBy && "agentId" in decision.askedBy
          ? sql`${decisions.askedBy}->>'agentId' = ${decision.askedBy.agentId}`
          : undefined,
        isNull(decisions.answer),
        isNull(decisions.endsAt),
        sql`date_trunc('milliseconds', ${decisions.changedAt}) = ${decision.changedAt.toISOString()}::timestamptz`,
      ),
      transaction,
    );
    if (!moved) return false;
    if (replacement) {
      const saved = await saveDecisionIn(
        transaction,
        decision.userId,
        { ...replacement, supersedes: decision.id },
        replacement.id,
      );
      if (!saved.isNew)
        throw new ToolError("invalid_input", "That replacement already waits.");
    }
    await alongside?.(transaction);
    return true;
  });
}

/** Saves what the owner said, once, and only until its time is over. From `now` on it can be carried out. */
export const saveAnswer = (
  decision: Decision,
  saved: SavedAnswer,
  now: Date,
  alongside?: SaveDelegation,
): Promise<boolean> => {
  const save = (database?: Pick<ReturnType<typeof db>, "update">) =>
    move(
      decision,
      "waiting",
      {
        status: "answered",
        answer: saved.answer,
        ...sealAnswer(decision, saved),
        ...(saved.context !== undefined && {
          encryptedContext: seal(
            key(),
            labelOf(decision, "context"),
            JSON.stringify(saved.context),
          ),
        }),
        nextTryAt: now,
      },
      or(isNull(decisions.endsAt), gt(decisions.endsAt, now)),
      database,
    );
  if (!alongside) return save();
  return db().transaction(async (transaction) => {
    if (!(await save(transaction))) return false;
    await alongside(transaction);
    return true;
  });
};

/**
 * Lets one that got stuck be carried out again, as often as at first. With
 * `instead`, that's done and no longer what the owner said before. Only one
 * gets it to go on: false when somebody else was first.
 */
export const resumeStuck = (
  decision: Decision,
  now: Date,
  instead?: "drop",
): Promise<boolean> =>
  move(decision, "stuck", {
    status: "answered",
    ...(instead && { answer: instead }),
    tries: 0,
    nextTryAt: now,
    encryptedProblem: null,
  });

/**
 * Takes an answer for one try, and counts it. Only one gets it: the time of
 * the next try is set in the same step. So when this one breaks off, that one is left.
 */
export async function startTry(
  { userId, id }: Pick<Decision, "userId" | "id">,
  now: Date,
  nextTry: (tries: number) => Date,
): Promise<Decision | undefined> {
  return db().transaction(async (transaction) => {
    const [due] = await transaction
      .select({ tries: decisions.tries })
      .from(decisions)
      .where(
        and(
          one(userId, id),
          eq(decisions.status, "answered"),
          lte(decisions.nextTryAt, now),
        ),
      )
      .for("update");
    if (!due) return undefined;
    const tries = due.tries + 1;
    const [row] = await transaction
      .update(decisions)
      .set({ tries, nextTryAt: nextTry(tries) })
      .where(one(userId, id))
      .returning();
    return row && openRow(row);
  });
}

/**
 * Whether this try is still the last one. A server can stand still in the middle
 * of one, and go on when the owner has dropped the decision or had it tried
 * again. Then `tries` starts at 0 again, so that can be the same. The time of
 * the next try can't: it has to be over before anybody else takes one.
 */
const isLastTry = ({ nextTryAt }: Decision) =>
  nextTryAt ? eq(decisions.nextTryAt, nextTryAt) : sql`false`;

const sealProblem = (decision: Decision, problem: Problem) => ({
  encryptedProblem: seal(
    key(),
    labelOf(decision, "problem"),
    JSON.stringify(problem),
  ),
});

/** Why the last try didn't work. It stays `answered`, for the next one. */
export async function noteProblem(
  decision: Decision,
  problem: Problem,
): Promise<void> {
  await db()
    .update(decisions)
    .set(sealProblem(decision, problem))
    .where(
      and(
        one(decision.userId, decision.id),
        eq(decisions.status, "answered"),
        isLastTry(decision),
      ),
    );
}

/** After the last try, it needs the owner again. False when there was another one since. */
export const markStuck = (
  decision: Decision,
  problem: Problem,
): Promise<boolean> =>
  move(
    decision,
    "answered",
    { status: "stuck", nextTryAt: null, ...sealProblem(decision, problem) },
    isLastTry(decision),
  );

/**
 * Notes that an answer is carried out. It doesn't matter which try that was: it
 * has worked, also when somebody took it for stuck meanwhile. But only for the
 * same answer. When the owner has dropped it since, its kind still has to hear
 * that, and "You dropped this" stays true.
 */
export async function endAnswered(
  decision: Decision,
  status: "done" | "dropped" | "late" | "gone",
  ending?: SavedEnding,
): Promise<boolean> {
  const encryptedEnding =
    ending && seal(key(), labelOf(decision, "ending"), JSON.stringify(ending));
  return move(
    decision,
    ["answered", "stuck"],
    {
      status,
      ...OVER,
      ...(status === "done" && decision.context !== undefined && decision.saved
        ? sealAnswer(decision, decision.saved)
        : { encryptedContext: null }),
      ...(encryptedEnding && { encryptedEnding }),
    },
    decision.saved
      ? eq(decisions.answer, decision.saved.answer)
      : isNull(decisions.answer),
  );
}

/** Nothing is left to decide. False when the owner has answered. */
export const endUndecided = (
  decision: Pick<Decision, "userId" | "id">,
): Promise<boolean> => move(decision, "waiting", { status: "gone", ...OVER });

/**
 * The owner drops one that can't be read, wherever it is. It looks again
 * whether that's still so, and nobody can change the row between the two:
 * otherwise this would end one that waits for an answer. False when it can be
 * read, or is over.
 */
export const endUnreadable = ({
  userId,
  id,
}: Pick<Decision, "userId" | "id">): Promise<boolean> =>
  db().transaction(async (transaction) => {
    const [row] = await transaction
      .select()
      .from(decisions)
      .where(
        and(
          one(userId, id),
          inArray(decisions.status, ["waiting", "answered", "stuck"]),
        ),
      )
      .for("update");
    if (!row || !tryRow(row).isUnreadable) return false;
    await transaction
      .update(decisions)
      .set({
        status: "dropped",
        answer: "drop",
        ...OVER,
        changedAt: sql`now()`,
      })
      .where(one(userId, id));
    return true;
  });

/** What has something to do by itself: an answer to carry out, or a time that's over. */
const isDue = (kinds: string[], now: Date) =>
  and(
    inArray(decisions.kind, kinds),
    or(
      and(eq(decisions.status, "answered"), lte(decisions.nextTryAt, now)),
      isOver(now),
    ),
  );

/**
 * The ones that wait the longest first. One that can't be read is put off until
 * tomorrow. Otherwise it would be due at every look, and ten of them would
 * leave no room for the others.
 */
export async function listDue(
  kinds: string[],
  now: Date,
  most: number,
): Promise<Decision[]> {
  const rows = await db()
    .select()
    .from(decisions)
    .where(isDue(kinds, now))
    .orderBy(sql`coalesce(${decisions.nextTryAt}, ${decisions.endsAt})`)
    .limit(most);
  const due: Decision[] = [];
  const unread: string[] = [];
  for (const each of rows.map(tryRow)) {
    if (each.isUnreadable) unread.push(each.id);
    else due.push(each);
  }
  if (unread.length > 0) {
    await db()
      .update(decisions)
      .set({
        status: "answered",
        answer: sql`coalesce(${decisions.answer}, 'late')`,
        nextTryAt: new Date(now.getTime() + DAY_MS),
      })
      .where(and(inArray(decisions.id, unread), isDue(kinds, now)));
  }
  return due;
}

export async function nextDue(kinds: string[]): Promise<Date | null> {
  const { status, nextTryAt, endsAt } = decisions;
  const [row] = await db()
    .select({
      at: sql<Date | null>`least(
        min(${nextTryAt}) filter (where ${status} = 'answered'),
        min(${endsAt}) filter (where ${status} = 'waiting')
      )`.mapWith(endsAt),
    })
    .from(decisions)
    .where(inArray(decisions.kind, kinds));
  return row?.at ?? null;
}

/** Withdrawn plans retain the encrypted review and reason beyond routine cleanup. */
export async function tidyDecisions(): Promise<void> {
  await db()
    .delete(decisions)
    .where(
      and(
        isNull(decisions.supersedes),
        inArray(decisions.status, [
          "done",
          "dropped",
          "late",
          "gone",
          "recorded",
        ]),
        sql`${decisions.changedAt} < now() - ${`${DAYS_LISTED} days`}::interval`,
      ),
    );
}

export async function tidyApprovalAnswers(): Promise<void> {
  const database = db();
  // A decision can wait for a retry indefinitely. Keep its actor and exact
  // answer until its own history has been removed.
  const hasDecision = database
    .select({ id: decisions.id })
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, approvalAnswers.userId),
        eq(sql`${decisions.id}::text`, approvalAnswers.itemId),
      ),
    );
  const hasFetchWindow = database
    .select({ id: approvals.id })
    .from(approvals)
    .where(
      and(
        eq(approvals.userId, approvalAnswers.userId),
        eq(approvals.delegatedActivityId, approvalAnswers.activityId),
        sql`${approvals.workerFetchUntil} > now()`,
      ),
    );
  await database
    .delete(approvalAnswers)
    .where(
      and(
        sql`${approvalAnswers.answeredAt} <= now() - ${`${DAYS_LISTED} days`}::interval`,
        notExists(hasDecision),
        notExists(hasFetchWindow),
        notExists(
          hasRunWaitingFor(approvalAnswers.userId, approvalAnswers.itemId),
        ),
      ),
    );
}

/** Older notifications referred to their decision. Old proposals also need the original sender label to disambiguate a group. */
export async function notificationDecisionSenders(
  userId: string,
  entries: readonly { requestId: string; from?: string | undefined }[],
) {
  if (!entries.length) return new Map<string, string>();
  const rows = await db()
    .select({
      id: decisions.id,
      asker: decisions.askedBy,
      about: decisions.about,
    })
    .from(decisions)
    .where(
      and(
        eq(decisions.userId, userId),
        inArray(
          decisions.id,
          entries.map(({ requestId }) => requestId),
        ),
      ),
    );
  const groupIds = rows.flatMap(({ asker, about }) =>
    !asker && z.uuid().safeParse(about).success ? [about] : [],
  );
  const proposals = groupIds.length
    ? await db()
        .selectDistinct({
          request: suggestions.request,
          agentId: agents.id,
          signIn: agents.name,
        })
        .from(suggestions)
        .innerJoin(
          agents,
          and(eq(agents.id, suggestions.agentId), eq(agents.userId, userId)),
        )
        .where(
          and(
            eq(suggestions.userId, userId),
            inArray(suggestions.request, groupIds),
          ),
        )
    : [];
  const senders = new Map<string, string>();
  for (const { id, asker, about } of rows) {
    if (asker && "agentId" in asker) {
      senders.set(id, asker.agentId);
    } else if (!asker) {
      const from = entries.find(({ requestId }) => requestId === id)?.from;
      const matches = proposals.filter(
        ({ request, signIn }) => request === about && signIn === from,
      );
      if (matches.length === 1 && matches[0])
        senders.set(id, matches[0].agentId);
    }
  }
  return senders;
}

/**
 * A change hint, never an authorization or action version. PostgreSQL gives
 * each replacement row a new xmin. Include identity so swaps and deletes
 * count too, and effective expiry even when cleanup hasn't run. Only the
 * digest leaves Postgres. Read BEFORE rendering so races cause a recheck.
 */
export async function pageVersion(userId: string, page: "tasks" | "approvals") {
  const questions = sql`(select string_agg(id::text || xmin::text ||
    coalesce((ends_at <= now())::text, ''), ',' order by id)
    from ${decisions} where user_id = ${userId})`;
  const runVersion = sql`(select string_agg(id::text || xmin::text, ',' order by id)
    from ${runs} where user_id = ${userId})`;
  const rows =
    page === "approvals"
      ? sql`
    (select string_agg(id::text || xmin::text || ${statusNow}, ',' order by id)
      from ${approvals} where user_id = ${userId})`
      : sql`
    (select string_agg(id::text || xmin::text, ',' order by id)
      from ${tasks} where user_id = ${userId}),
    (select xmin::text from ${queueSettings} where user_id = ${userId}),
    (select xmin::text from ${pauses} where user_id = ${userId})`;
  const result = await db().execute<{ version: string }>(sql`
    select md5(json_build_array(${questions}, ${runVersion}, ${rows})::text) as version`);
  const [row] = result.rows;
  if (!row) throw new Error("Missing page version");
  return row.version;
}
