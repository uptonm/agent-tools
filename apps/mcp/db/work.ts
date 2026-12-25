import { randomUUID } from "node:crypto";
import { seal, unseal } from "@agent-tools/internal";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notExists,
  or,
} from "drizzle-orm";
import { settings } from "../server/settings";
import { db } from "./client";
import { agents } from "./schema/agents";
import { machines } from "./schema/machines";
import {
  type Ending,
  type MadeKind,
  made,
  type Needs,
  taskCounts,
  tasks,
  tries,
} from "./schema/work";

export type { Ending, MadeKind, Needs };

/** For whoever ends tries together with something of their own. */
export type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

/** What a task without a row has. */
export const NO_NEEDS: Needs = { columns: [], tools: [] };

/** Who holds a task, or tried it. */
export type Taker =
  { readonly agentId: string } | { readonly machineId: string };

/** What Agent Tools knows about a task, next to what Linear says. */
export interface KnownTask {
  readonly needs: Needs;
  /** Set when only this agent may take it. */
  readonly forAgentId: string | null;
}

/** The same, with its tries. */
export interface TaskNow extends KnownTask {
  /** Who holds it now. */
  readonly heldBy: Taker | undefined;
  /**
   * Who tried it and didn't hold on, and when that try ended, the first one
   * first. Only the tries that count toward its two: not one that was stopped
   * from outside, and none from before the owner said to try again. One that
   * ended as done counts when the task is ready again, because then it wasn't.
   */
  readonly tried: readonly (Taker & { readonly endedAt: Date })[];
  /** While a try has ended here and Linear doesn't say so yet. */
  readonly isSettling: boolean;
  /**
   * Set while an agent wrote its words or its state and the owner hasn't said
   * yes to them. `isNew` for a task that an agent added and that never had
   * their yes: then it's new to them, and otherwise it has changed since.
   */
  readonly unseen:
    | { readonly agentId: string; readonly at: Date; readonly isNew: boolean }
    | undefined;
  /** The agent that added it, if one did. What it needed from the start is that agent's. */
  readonly addedByAgentId: string | null;
  /** What those who gave it back said that they lacked, the first one first. The task needs that since. */
  readonly lacked: readonly (Taker & { readonly missing: Needs })[];
}

export const UNKNOWN_TASK: TaskNow = {
  needs: NO_NEEDS,
  forAgentId: null,
  heldBy: undefined,
  tried: [],
  isSettling: false,
  unseen: undefined,
  addedByAgentId: null,
  lacked: [],
};

const takerOf = ({
  agentId,
  machineId,
}: {
  agentId: string | null;
  machineId: string | null;
}): Taker => (agentId !== null ? { agentId } : { machineId: machineId ?? "" });

const isTaker = (taker: Taker) =>
  "agentId" in taker
    ? eq(tries.agentId, taker.agentId)
    : eq(tries.machineId, taker.machineId);

function unseenOf({
  addedByAgentId,
  changedByAgentId,
  changedAt,
  allowedAt,
}: typeof tasks.$inferSelect): TaskNow["unseen"] {
  if (changedByAgentId === null || changedAt === null) return undefined;
  return {
    agentId: changedByAgentId,
    at: changedAt,
    isNew: addedByAgentId !== null && allowedAt === null,
  };
}

/** What's known about these issues of this owner, by Linear's ID. One without a row isn't in it. */
export async function knownTasks(
  userId: string,
  issueIds: readonly string[],
): Promise<ReadonlyMap<string, TaskNow>> {
  if (issueIds.length === 0) return new Map();
  const rows = await db()
    .select()
    .from(tasks)
    .where(
      and(eq(tasks.userId, userId), inArray(tasks.issueId, [...issueIds])),
    );
  if (rows.length === 0) return new Map();
  const all = await db()
    .select()
    .from(tries)
    .where(
      inArray(
        tries.taskId,
        rows.map(({ id }) => id),
      ),
    )
    .orderBy(asc(tries.startedAt));
  return new Map(
    rows.map((row) => {
      const { id, issueId, needs, forAgentId, triesFrom } = row;
      const own = all.filter(({ taskId }) => taskId === id);
      const open = own.find(({ endedAt }) => endedAt === null);
      const counted = own.flatMap((each) => {
        const { endedAt, ending } = each;
        const counts =
          endedAt !== null &&
          ending !== "stopped" &&
          (triesFrom === null || endedAt > triesFrom);
        return counts ? [{ ...takerOf(each), endedAt }] : [];
      });
      return [
        issueId,
        {
          needs,
          forAgentId,
          heldBy: open && takerOf(open),
          tried: counted,
          isSettling: own.some(
            ({ endedAt, settledAt }) => endedAt !== null && settledAt === null,
          ),
          unseen: unseenOf(row),
          addedByAgentId: row.addedByAgentId,
          lacked: own.flatMap((each) =>
            each.missing ? [{ ...takerOf(each), missing: each.missing }] : [],
          ),
        },
      ];
    }),
  );
}

/** The row of a task, made if there's none. Returns its ID. */
async function rowOf(
  userId: string,
  issueId: string,
  database: Pick<Transaction, "insert" | "select"> = db(),
): Promise<string> {
  await database
    .insert(tasks)
    .values({ userId, issueId, needs: NO_NEEDS })
    .onConflictDoNothing();
  const [row] = await database
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.issueId, issueId)));
  if (!row) throw new Error("The task's row is gone.");
  return row.id;
}

/** Says what a task needs and whom it's for. Whatever was there before is replaced. */
export async function describeTask(
  userId: string,
  issueId: string,
  { needs, forAgentId }: KnownTask,
): Promise<void> {
  await db()
    .insert(tasks)
    .values({ userId, issueId, needs, forAgentId })
    .onConflictDoUpdate({
      target: [tasks.userId, tasks.issueId],
      set: { needs, forAgentId },
    });
}

/**
 * The row of a task that's about to be made in Linear, under an ID of our own.
 * Saved first: if making it dies halfway, an agent's task is still known as an
 * agent's. Theirs waits for the owner's yes from its first moment.
 */
export async function noteNew(
  userId: string,
  issueId: string,
  needs: Needs,
  agentId: string | undefined,
  now: Date,
): Promise<void> {
  await db()
    .insert(tasks)
    .values({
      ...{ userId, issueId, needs },
      ...(agentId !== undefined && {
        addedByAgentId: agentId,
        changedByAgentId: agentId,
        changedAt: now,
      }),
    });
}

/** Linear never made it, so there's no such task. Only for one that nobody has tried. */
export async function forgetNew(
  userId: string,
  issueId: string,
): Promise<void> {
  await db()
    .delete(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.issueId, issueId),
        notExists(db().select().from(tries).where(eq(tries.taskId, tasks.id))),
      ),
    );
}

/**
 * An agent wrote a task's words or its state, so the owner's yes is asked for
 * again. The last one counts: that's whose words are there now.
 */
export async function noteChange(
  userId: string,
  issueId: string,
  agentId: string,
  now: Date,
): Promise<void> {
  const change = { changedByAgentId: agentId, changedAt: now };
  await db()
    .insert(tasks)
    .values({ userId, issueId, needs: NO_NEEDS, ...change })
    .onConflictDoUpdate({
      target: [tasks.userId, tasks.issueId],
      set: change,
    });
}

/** Linear's IDs of the issues that wait for the owner's yes, the one that waits longest first. */
export async function waitingForYes(userId: string): Promise<string[]> {
  const rows = await db()
    .select({ issueId: tasks.issueId })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), isNotNull(tasks.changedAt)))
    .orderBy(asc(tasks.changedAt));
  return rows.map(({ issueId }) => issueId);
}

/**
 * The owner's yes to what an agent wrote, from a page that was loaded at
 * `seenAt`. It doesn't count for what an agent changed since then. Returns
 * whether nothing waits for them any more.
 */
export async function allow(
  userId: string,
  issueId: string,
  seenAt: Date,
  now: Date,
): Promise<boolean> {
  const isIt = and(eq(tasks.userId, userId), eq(tasks.issueId, issueId));
  await db()
    .update(tasks)
    .set({ changedByAgentId: null, changedAt: null, allowedAt: now })
    .where(and(isIt, lt(tasks.changedAt, seenAt)));
  const [row] = await db()
    .select({ changedAt: tasks.changedAt })
    .from(tasks)
    .where(isIt);
  return !row || row.changedAt === null;
}

/** From now on, the task needs this too. */
export async function addNeeds(
  userId: string,
  issueId: string,
  more: Needs,
): Promise<void> {
  await db().transaction(async (transaction) => {
    const id = await rowOf(userId, issueId, transaction);
    const [row] = await transaction
      .select({ needs: tasks.needs })
      .from(tasks)
      .where(eq(tasks.id, id))
      .for("update");
    const before = row?.needs ?? NO_NEEDS;
    const isNew = ({ part, column }: Needs["columns"][number]) =>
      !before.columns.some(
        (each) => each.part === part && each.column === column,
      );
    const needs: Needs = {
      columns: [...before.columns, ...more.columns.filter(isNew)],
      tools: [...new Set([...before.tools, ...more.tools])],
    };
    await transaction.update(tasks).set({ needs }).where(eq(tasks.id, id));
  });
}

/** One try, as far as anybody may read it without its words. */
export interface Try {
  readonly id: string;
  readonly userId: string;
  readonly taskId: string;
  /** Linear's ID of the issue. */
  readonly issueId: string;
  readonly taker: Taker;
  readonly startedAt: Date;
  readonly heardAt: Date;
  readonly endedAt: Date | null;
  readonly ending: Ending | null;
}

const tryColumns = {
  id: tries.id,
  userId: tries.userId,
  taskId: tries.taskId,
  issueId: tasks.issueId,
  agentId: tries.agentId,
  machineId: tries.machineId,
  startedAt: tries.startedAt,
  heardAt: tries.heardAt,
  endedAt: tries.endedAt,
  ending: tries.ending,
};

type TryRow = Pick<
  typeof tries.$inferSelect,
  | "id"
  | "userId"
  | "taskId"
  | "agentId"
  | "machineId"
  | "startedAt"
  | "heardAt"
  | "endedAt"
  | "ending"
> & { issueId: string };

const toTry = ({ agentId, machineId, ...row }: TryRow): Try => ({
  ...row,
  taker: takerOf({ agentId, machineId }),
});

const selectTries = (database: Pick<Transaction, "select"> = db()) =>
  database
    .select(tryColumns)
    .from(tries)
    .innerJoin(tasks, eq(tasks.id, tries.taskId));

/**
 * Claims a task: one open try for it, and for an agent one at a time. `taken`
 * when somebody else holds the task, and `busy` when this agent holds another
 * one. Postgres decides both, so two claims at once can't both win.
 *
 * `disconnected` for an agent that the owner disconnected. Its row is locked
 * while the claim is made, so a disconnect comes before this or after it, and
 * `stopTriesOf` never misses a try.
 */
export async function claim(
  userId: string,
  issueId: string,
  taker: Taker,
  now: Date,
): Promise<Try | "taken" | "busy" | "disconnected"> {
  const taskId = await rowOf(userId, issueId);
  return db().transaction(async (transaction) => {
    if ("agentId" in taker) {
      const [agent] = await transaction
        .select({ disconnectedAt: agents.disconnectedAt })
        .from(agents)
        .where(and(eq(agents.id, taker.agentId), eq(agents.userId, userId)))
        .for("share");
      if (!agent || agent.disconnectedAt !== null) return "disconnected";
    }
    const [made] = await transaction
      .insert(tries)
      .values({
        id: randomUUID(),
        ...{ taskId, userId, startedAt: now, heardAt: now },
        agentId: "agentId" in taker ? taker.agentId : null,
        machineId: "machineId" in taker ? taker.machineId : null,
      })
      .onConflictDoNothing()
      .returning({ id: tries.id });
    if (made) {
      const id = made.id;
      return {
        ...{ id, userId, taskId, issueId, taker },
        ...{ startedAt: now, heardAt: now, endedAt: null, ending: null },
      };
    }
    const [open] = await transaction
      .select({ id: tries.id })
      .from(tries)
      .where(and(eq(tries.taskId, taskId), isNull(tries.endedAt)));
    return open ? "taken" : "busy";
  });
}

/** Takes a claim back as if it had never been, such as when Linear didn't follow. It's no try then. */
export async function unclaim(id: string): Promise<void> {
  await db()
    .delete(tries)
    .where(and(eq(tries.id, id), isNull(tries.endedAt)));
}

/** A try as it is now, whoever has changed it since. Undefined when it's gone. */
export async function findTry(id: string): Promise<Try | undefined> {
  const [row] = await selectTries().where(eq(tries.id, id));
  return row && toTry(row);
}

/** What this taker holds now, the oldest first. An agent holds one at most. */
export async function heldBy(userId: string, taker: Taker): Promise<Try[]> {
  const rows = await selectTries()
    .where(and(eq(tries.userId, userId), isTaker(taker), isNull(tries.endedAt)))
    .orderBy(asc(tries.startedAt));
  return rows.map(toTry);
}

/** Every task that somebody holds, for this owner. */
export async function allHeld(userId: string): Promise<Try[]> {
  const rows = await selectTries()
    .where(and(eq(tries.userId, userId), isNull(tries.endedAt)))
    .orderBy(asc(tries.startedAt));
  return rows.map(toTry);
}

const key = () => settings().KEY_ENCRYPTION_KEY;

/** Whose try it is, is part of the seal: words that were moved to another row don't open. */
const labelOf = (
  { userId, id }: Pick<Try, "userId" | "id">,
  what: "where" | "report",
) => `${userId}/try/${id}/${what}`;

/** The same, each with the last line that its holder said about where it is. */
export async function heldWithWords(
  userId: string,
): Promise<(Try & { where: string | undefined })[]> {
  const rows = await db()
    .select({ ...tryColumns, encryptedWhere: tries.encryptedWhere })
    .from(tries)
    .innerJoin(tasks, eq(tasks.id, tries.taskId))
    .where(and(eq(tries.userId, userId), isNull(tries.endedAt)))
    .orderBy(asc(tries.startedAt));
  return rows.map(({ encryptedWhere, ...row }) => ({
    ...toTry(row),
    where:
      encryptedWhere === null
        ? undefined
        : unseal(key(), labelOf(row, "where"), encryptedWhere),
  }));
}

/** The taker said how it goes. False when it no longer holds the task. */
export async function hear(
  held: Pick<Try, "userId" | "id">,
  where: string,
  now: Date,
): Promise<boolean> {
  const heard = await db()
    .update(tries)
    .set({
      heardAt: now,
      encryptedWhere: seal(key(), labelOf(held, "where"), where),
    })
    .where(and(eq(tries.id, held.id), isNull(tries.endedAt)))
    .returning({ id: tries.id });
  return heard.length > 0;
}

/**
 * Every agent of this owner that holds a task counts as heard at `now`. For
 * when the owner lets them go on after a pause, in which none could speak up.
 */
export async function hearAgents(userId: string, now: Date): Promise<void> {
  await db()
    .update(tries)
    .set({ heardAt: now })
    .where(
      and(
        eq(tries.userId, userId),
        isNotNull(tries.agentId),
        isNull(tries.endedAt),
        lt(tries.heardAt, now),
      ),
    );
}

/** What a try ends with. */
export interface LastWords {
  readonly report?: string;
  /** What its taker said that it lacked. */
  readonly missing?: Needs;
  readonly ifLastHeardAt?: Date;
}

/**
 * Ends a try. False when it had ended already, so that two who end it at once
 * don't both go on. Linear doesn't know yet: `settle` says when it does.
 *
 * With `ifLastHeardAt`, only when that's still its last word: the same
 * statement looks and ends, so a taker that speaks up meanwhile keeps its task.
 */
export async function endTry(
  held: Pick<Try, "userId" | "id">,
  ending: Ending,
  now: Date,
  { report, missing, ifLastHeardAt }: LastWords = {},
  database: Pick<Transaction, "update"> = db(),
): Promise<boolean> {
  const ended = await database
    .update(tries)
    .set({
      endedAt: now,
      ending,
      ...(missing !== undefined && { missing }),
      ...(report !== undefined && {
        encryptedReport: seal(key(), labelOf(held, "report"), report),
      }),
    })
    .where(
      and(
        eq(tries.id, held.id),
        isNull(tries.endedAt),
        ifLastHeardAt && eq(tries.heardAt, ifLastHeardAt),
      ),
    )
    .returning({ id: tries.id });
  return ended.length > 0;
}

/**
 * Ends what an agent holds, because it's disconnected. Part of the caller's
 * transaction, which has changed the agent's row. `claim` locks that row, so
 * no claim of this agent is under way: one that comes later finds it
 * disconnected.
 */
export async function stopTriesOf(
  transaction: Transaction,
  agentId: string,
  now: Date,
): Promise<void> {
  await transaction
    .update(tries)
    .set({ endedAt: now, ending: "stopped" })
    .where(and(eq(tries.agentId, agentId), isNull(tries.endedAt)));
}

/** Linear says by now how this try ended. */
export async function settle(id: string, now: Date): Promise<void> {
  await db()
    .update(tries)
    .set({ settledAt: now })
    .where(and(eq(tries.id, id), isNotNull(tries.endedAt)));
}

/**
 * Linear doesn't say after all how this try ended, though somebody found it
 * so: it was looked at while a change was on its way there.
 */
export async function unsettle(id: string): Promise<void> {
  await db()
    .update(tries)
    .set({ settledAt: null })
    .where(and(eq(tries.id, id), isNotNull(tries.endedAt)));
}

/** Whether a machine is signed out, or gone. Then nothing can speak for it. */
export async function isSignedOut(machineId: string): Promise<boolean> {
  const [machine] = await db()
    .select({ revokedAt: machines.revokedAt })
    .from(machines)
    .where(eq(machines.id, machineId));
  return !machine || machine.revokedAt !== null;
}

/**
 * The tries that have ended, and that Linear doesn't know about yet. The
 * oldest first. Of every owner, or of one, or of one of their issues.
 */
export async function unsettled(
  limit: number,
  of: { userId?: string; issueId?: string } = {},
): Promise<Try[]> {
  const rows = await selectTries()
    .where(
      and(
        isNotNull(tries.endedAt),
        isNull(tries.settledAt),
        of.userId === undefined ? undefined : eq(tries.userId, of.userId),
        of.issueId === undefined ? undefined : eq(tasks.issueId, of.issueId),
      ),
    )
    .orderBy(asc(tries.endedAt))
    .limit(limit);
  return rows.map(toTry);
}

/**
 * What anybody holds, for every owner, the quietest first. They're few: an
 * agent holds one task at a time.
 */
export async function openTries(limit: number): Promise<Try[]> {
  const rows = await selectTries()
    .where(isNull(tries.endedAt))
    .orderBy(asc(tries.heardAt))
    .limit(limit);
  return rows.map(toTry);
}

/** Notes that a try made something. False when the task had it already: then it isn't new. */
export async function noteMade(
  { id, taskId, userId }: Pick<Try, "id" | "taskId" | "userId">,
  kind: MadeKind,
  digest: string,
): Promise<boolean> {
  const noted = await db()
    .insert(made)
    .values({ taskId, tryId: id, userId, kind, digest })
    .onConflictDoNothing()
    .returning({ id: made.id });
  return noted.length > 0;
}

/** How many things a try made. */
export async function countMade(tryId: string): Promise<number> {
  return db().$count(made, eq(made.tryId, tryId));
}

/** A try with what its taker said. */
export interface TryWithWords extends Try {
  readonly where: string | undefined;
  readonly report: string | undefined;
  /** What it said that it lacked, which the task needs since. */
  readonly missing: Needs | null;
  readonly made: readonly MadeKind[];
}

/** Every try of a task with its words, the first one first. */
export async function triesOf(
  userId: string,
  issueId: string,
): Promise<TryWithWords[]> {
  const rows = await db()
    .select({
      ...tryColumns,
      encryptedWhere: tries.encryptedWhere,
      encryptedReport: tries.encryptedReport,
      missing: tries.missing,
    })
    .from(tries)
    .innerJoin(tasks, eq(tasks.id, tries.taskId))
    .where(and(eq(tries.userId, userId), eq(tasks.issueId, issueId)))
    .orderBy(asc(tries.startedAt));
  if (rows.length === 0) return [];
  const things = await db()
    .select({ tryId: made.tryId, kind: made.kind })
    .from(made)
    .where(
      inArray(
        made.tryId,
        rows.map(({ id }) => id),
      ),
    )
    .orderBy(asc(made.createdAt));
  return rows.map(({ encryptedWhere, encryptedReport, missing, ...row }) => {
    const open = (what: "where" | "report", sealed: string | null) =>
      sealed === null ? undefined : unseal(key(), labelOf(row, what), sealed);
    return {
      ...toTry(row),
      where: open("where", encryptedWhere),
      report: open("report", encryptedReport),
      missing,
      made: things
        .filter(({ tryId }) => tryId === row.id)
        .map(({ kind }) => kind),
    };
  });
}

/** A task by its own ID, for what only knows that. Undefined when it's another owner's, or gone. */
export async function findTask(
  userId: string,
  id: string,
): Promise<{ issueId: string; triesFrom: Date | null } | undefined> {
  const [row] = await db()
    .select({ issueId: tasks.issueId, triesFrom: tasks.triesFrom })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.id, id)));
  return row;
}

/** The ID of a task's row, or undefined when it has none. */
export async function taskIdOf(
  userId: string,
  issueId: string,
): Promise<string | undefined> {
  const [row] = await db()
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.issueId, issueId)));
  return row?.id;
}

/**
 * The owner said to try again: what was tried until `asOf` no longer counts.
 * Only when nothing was said since, so doing it twice gives no third pair.
 */
export async function forgetTries(
  userId: string,
  id: string,
  asOf: Date,
): Promise<void> {
  await db()
    .update(tasks)
    .set({ triesFrom: asOf })
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.id, id),
        or(isNull(tasks.triesFrom), lte(tasks.triesFrom, asOf)),
      ),
    );
}

/** When tries of this owner ended as done since then, the first one first. */
export async function doneSince(userId: string, since: Date): Promise<Date[]> {
  const rows = await db()
    .select({ endedAt: tries.endedAt })
    .from(tries)
    .where(
      and(
        eq(tries.userId, userId),
        eq(tries.ending, "done"),
        gte(tries.endedAt, since),
      ),
    )
    .orderBy(asc(tries.endedAt));
  return rows.flatMap(({ endedAt }) => (endedAt ? [endedAt] : []));
}

/** How many tasks couldn't move when somebody last looked at all of them. Undefined when nobody did, or there was nothing to count from. */
export async function savedCantMove(
  userId: string,
): Promise<number | undefined> {
  const [row] = await db()
    .select({ cantMove: taskCounts.cantMove })
    .from(taskCounts)
    .where(eq(taskCounts.userId, userId));
  return row?.cantMove;
}

/**
 * Saves what a look found, or with `undefined` that there's nothing to count
 * from. It writes only when that's another number than before: an agent may
 * look every minute.
 */
export async function saveCantMove(
  userId: string,
  cantMove: number | undefined,
): Promise<void> {
  if ((await savedCantMove(userId)) === cantMove) return;
  if (cantMove === undefined) {
    await db().delete(taskCounts).where(eq(taskCounts.userId, userId));
    return;
  }
  await db()
    .insert(taskCounts)
    .values({ userId, cantMove })
    .onConflictDoUpdate({ target: taskCounts.userId, set: { cantMove } });
}
