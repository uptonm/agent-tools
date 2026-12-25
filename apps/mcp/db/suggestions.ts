import { randomUUID } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  min,
  ne,
  not,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { traceOf } from "../server/trace";
import { db } from "./client";
import { agents, pauses } from "./schema/agents";
import { machines } from "./schema/machines";
import { type SuggestionStatus, suggestions } from "./schema/suggestions";
import { digestOf, openValues, sealValues } from "./sealed-values";

/** For each agent. */
const MOST_WAITING = 10;
/** Also for each agent, with those that replace its earlier ones. */
const MOST_AN_HOUR = 30;
/** An agent can ask in a loop, and a service such as GitHub only answers so often in an hour. */
const MINUTES_BETWEEN_LOOKS = 10;
/**
 * On Allow, for all agents of one owner together. Each is a commit on the main
 * branch of a repo, which can start a build. The next ones wait in line, and
 * none fails for this.
 */
export const MOST_SAVED_AN_HOUR = 30;
const HOUR_MS = 60 * 60_000;
/** Longer than the owner's yes is tried again. */
const DAYS_TO_SAVE = 2;
/** What came of it, for the agent. As long as an approval. */
const DAYS_LISTED = 30;

/** One text, by the part of Agent Tools that has it and the name that this part uses. */
export interface TextPlace {
  readonly userId: string;
  readonly kind: string;
  readonly place: string;
}

/** Some paragraphs of a text, exactly as they were written there. */
export interface Passage {
  readonly text: string;
  /** The section that the first of them is in. */
  readonly section: string;
}

export interface SavedChange {
  /** The paragraph that goes, as it's written. Undefined for a new text. */
  readonly before?: string;
  /** What comes in its place. Empty when nothing does. */
  readonly after: string;
  /** The section it's in. */
  readonly section: string;
  /** The agent's own words. */
  readonly why: string;
  /** The whole text that it was last saved into, for one that only leaves something out. Without it, nobody could tell later what stands in that place. */
  readonly base?: string;
  /** For one that's saved without a press, so that the owner can put it back: what was in the text, and what's in its place since. A new text has nothing that was there before. */
  readonly undo?: { readonly was?: Passage; readonly is: Passage };
}

/** Who suggests something: an agent, or a machine with the CLI. */
export type Suggester =
  { readonly agentId: string } | { readonly machineId: string };

export interface NewSuggestion extends TextPlace {
  readonly by: Suggester;
  readonly change: SavedChange;
}

/** One that's open: it waits, or the owner said yes and it isn't in the text yet. */
export interface OpenSuggestion extends NewSuggestion {
  readonly id: string;
  readonly request: string;
  readonly textDigest: string;
  readonly status: SuggestionStatus;
  readonly createdAt: Date;
  readonly approvedAt: Date | null;
  /** When the status last changed. */
  readonly changedAt: Date;
  /** It was on Allow, so nobody is asked about it. */
  readonly isAllowed: boolean;
  /** How often one on Allow has had its turn. */
  readonly tries: number;
  /** What it calls itself. Undefined for a machine. */
  readonly agent:
    | { readonly name: string; readonly returnsTo: string }
    | undefined;
  /** Of the pull request, when it's in one or was. */
  readonly link: string | undefined;
}

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];
type Row = typeof suggestions.$inferSelect;
type Names = Pick<Row, "id" | "userId" | "kind" | "textDigest"> &
  Pick<NewSuggestion, "by">;
type InText = Pick<Row, "textDigest">;
/** What the owner decides about at once, by the ID that its decision has too. */
export type OneRequest = Pick<Row, "userId" | "kind" | "request">;

/** The owner said yes to these, and they can still be saved. */
const CHOSEN: SuggestionStatus[] = ["saving", "failed"];
export const OPEN: SuggestionStatus[] = ["waiting", ...CHOSEN];
/** These may get into the text without us. A closed pull request can be opened again and merged. */
const AWAY: SuggestionStatus[] = ["proposed", "closed"];
const UNSETTLED: SuggestionStatus[] = [...OPEN, ...AWAY];

/** How one ends that waits, without the owner: its paragraph isn't there any more, or the place of the whole text isn't. */
type Over = "outdated" | "gone";

const now = sql`now()`;
const daysAgo = (days: number) => sql`now() - ${`${days} days`}::interval`;
const hourBefore = (time: Date) => new Date(time.getTime() - HOUR_MS);

/** On Allow, and not in the text yet: it waits for its turn, or has it right now. */
const isInLine = and(
  eq(suggestions.isAllowed, true),
  inArray(suggestions.status, CHOSEN),
);
/** Nobody has decided about it, and it isn't in the text. */
const isUndecided = or(eq(suggestions.status, "waiting"), isInLine);

const idOf = (by: Suggester) => ("agentId" in by ? by.agentId : by.machineId);
const isBy = (by: Suggester) =>
  "agentId" in by
    ? eq(suggestions.agentId, by.agentId)
    : eq(suggestions.machineId, by.machineId);
/** The table makes sure that one of the two is there. */
const byOf = ({ agentId, machineId }: Row): Suggester =>
  agentId !== null ? { agentId } : { machineId: machineId ?? "" };
const namesOf = (row: Row): Names => ({ ...row, by: byOf(row) });

/** Who suggested it and the text are part of it, so a row that somebody changed doesn't open. */
const labelOf = (
  { userId, id, by, kind, textDigest }: Names,
  what: "change" | "answer",
) => `${userId}/suggestion/${id}/${idOf(by)}/${kind}/${textDigest}/${what}`;

/** A new text's name is an agent's own words too, so the place is as private as the change. */
function sealChange(
  names: Names,
  { place, change }: Pick<NewSuggestion, "place" | "change">,
): string {
  const { before, after, section, why, base, undo } = change;
  return sealValues(labelOf(names, "change"), {
    place,
    ...(before !== undefined && { before }),
    after,
    section,
    why,
    ...(base !== undefined && { base }),
    ...(undo && {
      ...(undo.was && { was: undo.was.text, wasIn: undo.was.section }),
      ...{ is: undo.is.text, isIn: undo.is.section },
    }),
  });
}

/** Undefined for what nobody can read any more, such as after a change by hand or with another key. */
function open(row: Row, what: "change" | "answer", sealed: string) {
  try {
    return openValues(labelOf(namesOf(row), what), sealed);
  } catch (error) {
    console.error(
      `A suggestion's ${what} can't be read, ${row.id}: ${traceOf(error)}`,
    );
    return undefined;
  }
}

function openChange(row: Row, sealed: string) {
  const values = open(row, "change", sealed);
  if (!values) return undefined;
  const { place = "", before, after = "", section = "", why = "" } = values;
  const { base, was, wasIn = "", is, isIn = "" } = values;
  const undo =
    is === undefined
      ? undefined
      : {
          ...(was !== undefined && { was: { text: was, section: wasIn } }),
          is: { text: is, section: isIn },
        };
  return { place, change: { before, after, section, why, base, undo } };
}

const textDigestOf = ({ userId, kind, place }: TextPlace): string =>
  digestOf("suggestions for", userId, kind, place);

/** The same for the same change by the same one, whatever its reason. */
const changeDigestOf = ({ by, change, ...text }: NewSuggestion): string =>
  digestOf(
    "suggestion",
    idOf(by),
    textDigestOf(text),
    change.section,
    change.before ?? null,
    change.after,
  );

/** With what's in them. What was decided has nothing in it any more. One that can't be read is left out, so it never stops the others. */
async function listOpen(
  database: Pick<Transaction, "select">,
  condition: ReturnType<typeof and>,
): Promise<OpenSuggestion[]> {
  const rows = await database
    .select({ row: suggestions, name: agents.name, to: agents.returnsTo })
    .from(suggestions)
    .leftJoin(agents, eq(agents.id, suggestions.agentId))
    .where(condition)
    .orderBy(suggestions.createdAt, suggestions.id);
  return rows.flatMap(({ row, name, to }) => {
    const { encryptedChange: sealed } = row;
    const opened = sealed === null ? undefined : openChange(row, sealed);
    if (!opened) return [];
    const agent =
      name === null || to === null ? undefined : { name, returnsTo: to };
    const { link } = toResult(row);
    return { ...row, ...opened, by: byOf(row), agent, link };
  });
}

const isIn = ({ userId, kind, request }: OneRequest) =>
  and(
    eq(suggestions.userId, userId),
    eq(suggestions.kind, kind),
    eq(suggestions.request, request),
  );

/** All that the owner decides about at once, in the order they came in. */
export const listRequest = (request: OneRequest): Promise<OpenSuggestion[]> =>
  listOpen(db(), isIn(request));

/** What an agent calls itself. A machine has no name of its own here. */
export async function readNameOf(
  userId: string,
  by: Suggester,
): Promise<string | undefined> {
  if ("machineId" in by) return undefined;
  const [agent] = await db()
    .select({ name: agents.name })
    .from(agents)
    .where(and(eq(agents.id, by.agentId), eq(agents.userId, userId)));
  if (!agent) throw new ToolError("not_allowed", "There's no such agent.");
  return agent.name;
}

/** Only one of this request, whatever ID somebody comes with. */
const oneOf = (request: OneRequest, id: string) =>
  and(eq(suggestions.id, id), isIn(request));

/** With what came of it: the owner's sentence, or where a proposed one is. */
function toResult(row: Row): {
  status: SuggestionStatus;
  isAllowed: boolean;
  answer?: string;
  link?: string;
} {
  const { status, isAllowed, encryptedAnswer } = row;
  return {
    ...{ status, isAllowed },
    ...(encryptedAnswer && open(row, "answer", encryptedAnswer)),
  };
}

/** One that has nothing in it any more has a result still. */
export async function readResult(request: OneRequest, id: string) {
  const [row] = await db().select().from(suggestions).where(oneOf(request, id));
  return row && toResult(row);
}

/**
 * Until the transaction ends, nobody else changes what's suggested for this
 * text. Whatever ends one that waits needs this. Otherwise another one could
 * join it at that moment, and nobody would ask the owner about that one.
 */
async function lockText(
  transaction: Transaction,
  { textDigest }: InText,
): Promise<void> {
  const lock = `suggestions/${textDigest}`;
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`,
  );
}

/**
 * One at a time for each agent, or two could both be the last that fits. And
 * none once the owner has disconnected it: saved now, it would still be there
 * when it's let back in.
 */
async function lockSuggester(
  transaction: Transaction,
  { userId, by }: NewSuggestion,
): Promise<void> {
  const [one] =
    "agentId" in by
      ? await transaction
          .select({ endedAt: agents.disconnectedAt })
          .from(agents)
          .where(and(eq(agents.id, by.agentId), eq(agents.userId, userId)))
          .for("no key update")
      : await transaction
          .select({ endedAt: machines.revokedAt })
          .from(machines)
          .where(
            and(eq(machines.id, by.machineId), eq(machines.userId, userId)),
          )
          .for("no key update");
  if (one && !one.endedAt) return;
  const what = "agentId" in by ? "agent" : "machine";
  throw new ToolError("not_allowed", `The owner disconnected this ${what}.`);
}

/** The same one from before, while that's open or its agent hasn't heard what came of it: until then, the owner's answer still counts. */
async function findSame(transaction: Transaction, suggestion: NewSuggestion) {
  const [same] = await transaction
    .select({ id: suggestions.id, status: suggestions.status })
    .from(suggestions)
    .where(
      and(
        isBy(suggestion.by),
        eq(suggestions.digest, changeDigestOf(suggestion)),
        or(
          inArray(suggestions.status, ["waiting", "saving"]),
          and(
            inArray(suggestions.status, [
              ...(["saved", "proposed", "denied"] as const),
              ...(["reworded", "closed", "undone"] as const),
            ]),
            isNull(suggestions.fetchedAt),
          ),
        ),
      ),
    )
    .limit(1);
  return same;
}

/** Whether one for the same text is about the same paragraph. */
type IsSameSpot = (other: OpenSuggestion) => boolean;

/** All that nobody has decided about for the same paragraph. */
const listSpot = async (
  transaction: Transaction,
  { textDigest }: InText,
  isSameSpot: IsSameSpot,
): Promise<OpenSuggestion[]> =>
  (
    await listOpen(
      transaction,
      and(eq(suggestions.textDigest, textDigest), isUndecided),
    )
  ).filter(isSameSpot);

/** Of these, what the same one suggested before. */
const idsOfOwn = (there: readonly OpenSuggestion[], by: Suggester) =>
  there.filter((other) => idOf(other.by) === idOf(by)).map(({ id }) => id);

/** Ends them for a newer one, and returns them as they are now. */
const replace = (transaction: Transaction, which: ReturnType<typeof and>) =>
  transaction
    .update(suggestions)
    .set({ status: "replaced", encryptedChange: null, changedAt: now })
    .where(and(which, isUndecided))
    .returning();

async function insert(
  transaction: Transaction,
  suggestion: NewSuggestion,
  row: Pick<typeof suggestions.$inferInsert, "request"> &
    Partial<typeof suggestions.$inferInsert>,
): Promise<string> {
  const { userId, by, kind } = suggestion;
  const textDigest = textDigestOf(suggestion);
  const names = { id: randomUUID(), userId, by, kind, textDigest };
  await transaction.insert(suggestions).values({
    ...{ id: names.id, userId, kind, textDigest },
    ...("agentId" in by
      ? { agentId: by.agentId }
      : { machineId: by.machineId }),
    digest: changeDigestOf(suggestion),
    encryptedChange: sealChange(names, suggestion),
    ...row,
  });
  return names.id;
}

/** An agent can suggest in a loop, and the owner has to read all of it. A machine is the owner's own, and has no limits. */
async function checkLimits(
  transaction: Transaction,
  by: Suggester,
): Promise<void> {
  if ("machineId" in by) return;
  const lately = await transaction.$count(
    suggestions,
    and(
      isBy(by),
      eq(suggestions.isAllowed, false),
      sql`${suggestions.createdAt} > now() - interval '1 hour'`,
    ),
  );
  if (lately >= MOST_AN_HOUR) {
    throw new ToolError(
      "rate_limited",
      `You've made ${MOST_AN_HOUR} suggestions in the last hour, so this one wasn't saved. Try again later.`,
    );
  }
  const waiting = await transaction.$count(
    suggestions,
    and(isBy(by), eq(suggestions.status, "waiting")),
  );
  if (waiting >= MOST_WAITING) {
    throw new ToolError(
      "rate_limited",
      "The owner still has too many of your suggestions to decide about, so this one wasn't saved. Wait until they have decided.",
    );
  }
}

/**
 * Saves a suggestion for the owner to decide about. It joins the request that
 * one for the same paragraph waits in. With a new `request`, it's the first in
 * there. Undefined when that isn't how it is: there's none to join, or there
 * is one already. Then nothing is saved. An agent has one suggestion for a
 * paragraph, so an earlier one is replaced.
 */
export async function addSuggestion(
  transaction: Transaction,
  suggestion: NewSuggestion,
  isSameSpot: IsSameSpot,
  request?: string,
): Promise<
  { id: string; status: SuggestionStatus; isNew: boolean } | undefined
> {
  const { by } = suggestion;
  const textDigest = textDigestOf(suggestion);
  await lockSuggester(transaction, suggestion);
  await lockText(transaction, { textDigest });
  const same = await findSame(transaction, suggestion);
  if (same) return { ...same, isNew: false };

  const there = await listSpot(transaction, { textDigest }, isSameSpot);
  const joined = there.find(({ status }) => status === "waiting")?.request;
  if ((joined === undefined) === (request === undefined)) return undefined;
  const into = joined ?? request ?? "";
  // Also what doesn't fit any more, and what still stood in line.
  await replace(
    transaction,
    and(
      isBy(by),
      or(
        eq(suggestions.request, into),
        inArray(suggestions.id, idsOfOwn(there, by)),
      ),
    ),
  );
  await checkLimits(transaction, by);
  const id = await insert(transaction, suggestion, { request: into });
  return { id, status: "waiting", isNew: true };
}

/** The same in a transaction of its own, for one that joins others. */
export const joinRequest = (
  suggestion: NewSuggestion,
  isSameSpot: IsSameSpot,
) =>
  db().transaction((transaction) =>
    addSuggestion(transaction, suggestion, isSameSpot),
  );

/**
 * Puts one on Allow in line, and nobody is asked about it. It can have its turn
 * at once. Undefined when the owner has to decide after all, because they have
 * said no to exactly this, or put it back. `empty` is for `withdrawEmpty`.
 */
export const addAllowed = (
  suggestion: NewSuggestion,
  isSameSpot: IsSameSpot,
  at: Date,
): Promise<
  { id: string; isNew: boolean; empty: readonly OneRequest[] } | undefined
> =>
  db().transaction(async (transaction) => {
    const { by } = suggestion;
    const textDigest = textDigestOf(suggestion);
    await lockSuggester(transaction, suggestion);
    await lockText(transaction, { textDigest });
    const same = await findSame(transaction, suggestion);
    if (same) return { id: same.id, isNew: false, empty: [] };
    const refused = await transaction.$count(
      suggestions,
      and(
        isBy(by),
        eq(suggestions.digest, changeDigestOf(suggestion)),
        inArray(suggestions.status, ["denied", "undone"]),
      ),
    );
    if (refused > 0) return undefined;
    const there = await listSpot(transaction, { textDigest }, isSameSpot);
    const replaced = await replace(
      transaction,
      inArray(suggestions.id, idsOfOwn(there, by)),
    );
    const id = await insert(transaction, suggestion, {
      ...{ request: randomUUID(), status: "saving" },
      ...{ isAllowed: true, nextTryAt: at },
    });
    return { id, isNew: true, empty: await emptyOf(transaction, replaced) };
  });

/**
 * Gives one on Allow its turn, and says which one that is. `full` when there
 * were enough in the last hour, and `not now` when it's over or somebody else
 * has just given it one. Its next turn is set with this, in case this one never
 * comes back.
 */
export const takeTurn = (
  { id, userId, kind }: Names,
  at: Date,
  nextTryAt: (tries: number) => Date,
): Promise<number | "full" | "not now"> =>
  db().transaction(async (transaction) => {
    // One at a time for each owner, or two could both be the last of an hour.
    const lock = `suggestions in line/${userId}/${kind}`;
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`,
    );
    const lately = await transaction.$count(
      suggestions,
      and(isTriedAfter(userId, kind, hourBefore(at)), ne(suggestions.id, id)),
    );
    if (lately >= MOST_SAVED_AN_HOUR) return "full";
    const isNext = and(
      eq(suggestions.id, id),
      isInLine,
      lte(suggestions.nextTryAt, at),
    );
    const [before] = await transaction
      .select({ tries: suggestions.tries })
      .from(suggestions)
      .where(isNext)
      .for("no key update");
    if (!before) return "not now";
    const tries = before.tries + 1;
    await transaction
      .update(suggestions)
      .set({ tries, triedAt: at, nextTryAt: nextTryAt(tries) })
      .where(isNext);
    return tries;
  });

const isTriedAfter = (userId: string, kind: string, time: Date) =>
  and(
    eq(suggestions.userId, userId),
    eq(suggestions.kind, kind),
    gt(suggestions.triedAt, time),
  );

/** While the owner has paused all agents, nothing in line has a turn. */
const isGoingOn = isNull(pauses.userId);

/** When the next one in line can have its turn, for whichever owner that is. Null when none can, also while they're all paused. */
export async function nextTurn(kind: string, at: Date): Promise<Date | null> {
  const lines = await db()
    .select({
      userId: suggestions.userId,
      first: min(suggestions.nextTryAt),
    })
    .from(suggestions)
    .leftJoin(pauses, eq(pauses.userId, suggestions.userId))
    .where(and(eq(suggestions.kind, kind), isInLine, isGoingOn))
    .groupBy(suggestions.userId);
  const times = await Promise.all(
    lines.map(async ({ userId, first }) => {
      const [last] = await db()
        .select({ triedAt: suggestions.triedAt })
        .from(suggestions)
        .where(isTriedAfter(userId, kind, hourBefore(at)))
        .orderBy(desc(suggestions.triedAt))
        .limit(1)
        .offset(MOST_SAVED_AN_HOUR - 1);
      const hasRoomAt = last?.triedAt ? last.triedAt.getTime() + HOUR_MS : 0;
      return Math.max(first?.getTime() ?? 0, hasRoomAt);
    }),
  );
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}

/** Those in line that could have their turn now, the first one first. What nobody can read any more ends with this, or it would be due forever. */
export async function listTurns(
  kind: string,
  at: Date,
): Promise<OpenSuggestion[]> {
  const isDue = and(
    eq(suggestions.kind, kind),
    isInLine,
    lte(suggestions.nextTryAt, at),
  );
  await endUnreadable(isDue);
  const paused = db().select({ userId: pauses.userId }).from(pauses);
  return listOpen(db(), and(isDue, not(inArray(suggestions.userId, paused))));
}

/** Somebody else, or the same one, was first. */
type Moved = "waits" | "over";

/**
 * The owner has to decide about one on Allow after all. It leaves the line and
 * joins the request for the same paragraph, or it's the first in a new one, as
 * with `addSuggestion`. `over` when it isn't in line any more, or when its
 * agent has suggested something else there since.
 */
export async function leaveLine(
  transaction: Transaction,
  one: OpenSuggestion,
  isSameSpot: IsSameSpot,
  request?: string,
): Promise<Moved | undefined> {
  await lockText(transaction, one);
  const isThis = and(eq(suggestions.id, one.id), isInLine);
  const [still] = await transaction
    .select({ id: suggestions.id })
    .from(suggestions)
    .where(isThis);
  if (!still) return "over";
  const waiting = (await listSpot(transaction, one, isSameSpot)).filter(
    ({ status }) => status === "waiting",
  );
  if (idsOfOwn(waiting, one.by).length > 0) {
    await replace(transaction, isThis);
    return "over";
  }
  const joined = waiting[0]?.request;
  if ((joined === undefined) === (request === undefined)) return undefined;
  await transaction
    .update(suggestions)
    .set({
      ...{ status: "waiting", isAllowed: false, changedAt: now },
      // It didn't use up its turn: nothing was saved.
      ...{ request: joined ?? request, triedAt: null, nextTryAt: null },
    })
    .where(isThis);
  return "waits";
}

/** The same in a transaction of its own, for one that joins others. */
export const joinFromLine = (one: OpenSuggestion, isSameSpot: IsSameSpot) =>
  db().transaction((transaction) => leaveLine(transaction, one, isSameSpot));

/**
 * Puts all that still wait in a request into another one, and says how many.
 * With the lock, one that comes at this moment moves too, or already joins the
 * other request.
 */
export async function moveWaiting(
  transaction: Transaction,
  from: InText & Pick<Row, "request">,
  request: string,
): Promise<number> {
  await lockText(transaction, from);
  const moved = await transaction
    .update(suggestions)
    .set({ request })
    .where(
      and(
        eq(suggestions.request, from.request),
        eq(suggestions.status, "waiting"),
      ),
    )
    .returning({ id: suggestions.id });
  return moved.length;
}

/**
 * The one that the owner said yes to: before anything else happens, and again
 * before each time that it's saved, then with what's saved. Returns when the
 * yes was, the same each time, and nothing once it's over, such as when they
 * dropped it meanwhile.
 */
export const noteSaving = (
  chosen: Names,
  next?: Pick<NewSuggestion, "place" | "change">,
): Promise<Date | undefined> =>
  db().transaction(async (transaction) => {
    await lockText(transaction, chosen);
    const noted = await transaction
      .update(suggestions)
      .set({
        status: "saving",
        ...(next && { encryptedChange: sealChange(chosen, next) }),
        lookedAt: null,
        approvedAt: sql`coalesce(${suggestions.approvedAt}, now())`,
        changedAt: now,
      })
      .where(
        and(eq(suggestions.id, chosen.id), inArray(suggestions.status, OPEN)),
      )
      .returning({ approvedAt: suggestions.approvedAt });
    return noted[0]?.approvedAt ?? undefined;
  });

/**
 * It's in the text, so no other one for the same paragraph fits any more. That
 * counts more than what was noted before, such as that the owner dropped it.
 * One on Allow keeps what it was, because nobody has seen it yet.
 */
export async function noteSaved(saved: OpenSuggestion): Promise<void> {
  const { id, isAllowed, ...suggestion } = saved;
  await db().transaction(async (transaction) => {
    await lockText(transaction, suggestion);
    await transaction
      .update(suggestions)
      .set({
        status: "saved",
        encryptedChange: isAllowed ? sealChange(saved, saved) : null,
        encryptedAnswer: null,
        changedAt: now,
      })
      // One that's noted twice keeps its time, and what they put back stays that.
      .where(
        and(
          eq(suggestions.id, id),
          notInArray(suggestions.status, ["saved", "undone"]),
        ),
      );
    await transaction
      .update(suggestions)
      .set({ status: "outdated", encryptedChange: null, changedAt: now })
      .where(
        and(
          eq(suggestions.request, suggestion.request),
          ne(suggestions.id, id),
          eq(suggestions.status, "waiting"),
        ),
      );
  });
}

/**
 * It isn't in the text, and nothing more can be done here for it. So another
 * one for the same paragraph still fits. It keeps what it's about, to see
 * later whether it got there. That's also for one that was closed and that
 * somebody has opened again. One that the owner dropped meanwhile stays
 * dropped: what it's about is gone, so nothing could ever find that out.
 */
export const noteProposed = (chosen: Names, link: string): Promise<void> =>
  db().transaction(async (transaction) => {
    await lockText(transaction, chosen);
    await transaction
      .update(suggestions)
      .set({
        status: "proposed",
        encryptedAnswer: sealValues(labelOf(chosen, "answer"), { link }),
        changedAt: now,
      })
      .where(
        and(
          eq(suggestions.id, chosen.id),
          inArray(suggestions.status, [...CHOSEN, "closed"]),
        ),
      );
  });

/**
 * Somebody has dealt with a proposed one, and what the owner approved isn't in
 * the text. One that was closed keeps what it's about until it's tidied away,
 * and nothing puts that off.
 */
export const noteEnded = (
  chosen: Names,
  status: "reworded" | "closed",
  link: string,
): Promise<void> =>
  db().transaction(async (transaction) => {
    await lockText(transaction, chosen);
    await transaction
      .update(suggestions)
      .set({
        ...{ status, changedAt: now },
        ...(status === "reworded" && { encryptedChange: null }),
        encryptedAnswer: sealValues(labelOf(chosen, "answer"), { link }),
      })
      .where(
        and(
          eq(suggestions.id, chosen.id),
          inArray(suggestions.status, [...CHOSEN, ...AWAY, "dropped"]),
          ne(suggestions.status, status),
        ),
      );
  });

/** The owner said yes, and it can't be saved. It stays readable, in case they try again. */
export async function noteFailed(
  request: OneRequest,
  id: string,
): Promise<void> {
  await db()
    .update(suggestions)
    .set({ status: "failed", changedAt: now })
    .where(and(oneOf(request, id), eq(suggestions.status, "saving")));
}

/** One on Allow that was in the text, and that the owner has taken out again. */
export async function noteUndone({ id }: Pick<Row, "id">): Promise<void> {
  await db()
    .update(suggestions)
    .set({ status: "undone", changedAt: now })
    .where(and(eq(suggestions.id, id), eq(suggestions.status, "saved")));
}

/** They don't try again. From now on, no try starts any more. */
export async function noteDropped(request: OneRequest): Promise<void> {
  await db()
    .update(suggestions)
    .set({ status: "dropped", encryptedChange: null, changedAt: now })
    .where(and(isIn(request), inArray(suggestions.status, CHOSEN)));
}

/** With the lock. Returns those that it ended, as they are now: they may have another status or request than when somebody read them. */
async function markOutdated(
  transaction: Transaction,
  outdated: readonly Names[],
  which: ReturnType<typeof and>,
  status: Over = "outdated",
): Promise<OneRequest[]> {
  const ids = outdated.map(({ id }) => id);
  return transaction
    .update(suggestions)
    .set({ status, encryptedChange: null, changedAt: now })
    .where(and(inArray(suggestions.id, ids), which))
    .returning();
}

/**
 * Those for one text that wait and no longer fit it, while the owner looks.
 * One that they said yes to stays: only whoever saves it knows whether it's in
 * the text already.
 */
export async function noteOutdated(outdated: readonly Names[]): Promise<void> {
  const [first] = outdated;
  if (!first) return;
  await db().transaction(async (transaction) => {
    await lockText(transaction, first);
    await markOutdated(transaction, outdated, isUndecided);
  });
}

/** One that the owner said yes to or that's on Allow, that surely isn't in the text, and that no longer fits it. */
export const noteTooLate = (chosen: Names): Promise<void> =>
  db().transaction(async (transaction) => {
    await lockText(transaction, chosen);
    await markOutdated(
      transaction,
      [chosen],
      inArray(suggestions.status, CHOSEN),
    );
  });

/** The owner's no to one request, with their own sentence if they wrote one. */
export async function noteDenied(
  denied: readonly Names[],
  answer: string | undefined,
): Promise<void> {
  const [first] = denied;
  if (!first) return;
  await db().transaction(async (transaction) => {
    await lockText(transaction, first);
    for (const names of denied) {
      await transaction
        .update(suggestions)
        .set({
          status: "denied",
          encryptedChange: null,
          encryptedAnswer: answer
            ? sealValues(labelOf(names, "answer"), { answer })
            : null,
          changedAt: now,
        })
        .where(
          and(eq(suggestions.id, names.id), eq(suggestions.status, "waiting")),
        );
    }
  });
}

/** What came of an agent's own suggestion. In the same step, it notes that the agent heard it, once it's over. */
export async function fetchOutcome(kind: string, by: Suggester, id: string) {
  const { fetchedAt } = suggestions;
  const isOver = notInArray(suggestions.status, OPEN);
  const [row] = await db()
    .update(suggestions)
    .set({
      fetchedAt: sql`case when ${isOver} then coalesce(${fetchedAt}, now()) end`,
    })
    .where(and(eq(suggestions.id, id), isBy(by), eq(suggestions.kind, kind)))
    .returning();
  return row && toResult(row);
}

/**
 * Whether the home may be asked about one again because its agent asks. True
 * at most once in a while, also for several at the same moment. A new try
 * starts that over, because then there's something new to hear.
 */
export async function takeLook({ id }: Pick<Row, "id">): Promise<boolean> {
  const { lookedAt } = suggestions;
  const taken = await db()
    .update(suggestions)
    .set({ lookedAt: now })
    .where(
      and(
        eq(suggestions.id, id),
        or(
          isNull(lookedAt),
          sql`${lookedAt} < now() - make_interval(mins => ${MINUTES_BETWEEN_LOOKS})`,
        ),
      ),
    )
    .returning({ id: suggestions.id });
  return taken.length > 0;
}

/** One of an agent's own that still waits, that the owner said yes to, or that's on Allow, and that wasn't in the text so far. */
export async function findOwnOpen(
  kind: string,
  by: Suggester,
  id: string,
): Promise<OpenSuggestion | undefined> {
  const [own] = await listOpen(
    db(),
    and(
      eq(suggestions.id, id),
      isBy(by),
      eq(suggestions.kind, kind),
      inArray(suggestions.status, UNSETTLED),
    ),
  );
  return own;
}

/** Those with nothing open left in them. Only with the lock, or one could join them meanwhile. Afterwards none can: it only joins one that waits. */
async function emptyOf(
  transaction: Transaction,
  ended: readonly OneRequest[],
): Promise<OneRequest[]> {
  const empty = new Map<string, OneRequest>();
  for (const { userId, kind, request } of ended) {
    const open = await transaction.$count(
      suggestions,
      and(eq(suggestions.request, request), inArray(suggestions.status, OPEN)),
    );
    if (open === 0) empty.set(request, { userId, kind, request });
  }
  return [...empty.values()];
}

/** The same while the owner isn't looking. Returns the requests with nothing left in them, for `withdrawEmpty`. */
export async function endOutdated(
  outdated: readonly OpenSuggestion[],
  status?: Over,
): Promise<OneRequest[]> {
  const [first] = outdated;
  if (!first) return [];
  return db().transaction(async (transaction) => {
    await lockText(transaction, first);
    return emptyOf(
      transaction,
      await markOutdated(transaction, outdated, isUndecided, status),
    );
  });
}

/** One on Allow whose agent isn't there any more. */
export async function noteCancelled({ id }: Pick<Row, "id">): Promise<void> {
  await db()
    .update(suggestions)
    .set({ status: "cancelled", encryptedChange: null, changedAt: now })
    .where(and(eq(suggestions.id, id), isInLine));
}

/** What agents have changed in a text without a press, or are about to. */
export const listAllowedIn = (text: TextPlace): Promise<OpenSuggestion[]> =>
  listOpen(
    db(),
    and(
      eq(suggestions.textDigest, textDigestOf(text)),
      eq(suggestions.isAllowed, true),
      inArray(suggestions.status, [...CHOSEN, "saved", "proposed", "undone"]),
    ),
  );

/** What waits in a pull request for the owner to merge it, with or without a press before. */
export const listProposed = (
  userId: string,
  kind: string,
): Promise<OpenSuggestion[]> =>
  listOpen(
    db(),
    and(
      eq(suggestions.userId, userId),
      eq(suggestions.kind, kind),
      eq(suggestions.status, "proposed"),
    ),
  );

/** One on Allow that's in the text, whatever ID somebody comes with. */
export async function findAllowed(
  userId: string,
  kind: string,
  id: string,
): Promise<OpenSuggestion | undefined> {
  const [one] = await listOpen(
    db(),
    and(
      eq(suggestions.id, id),
      eq(suggestions.userId, userId),
      eq(suggestions.kind, kind),
      eq(suggestions.isAllowed, true),
      eq(suggestions.status, "saved"),
    ),
  );
  return one;
}

/** How many stand in line, in all texts together. */
export const countInLine = (userId: string, kind: string): Promise<number> =>
  db().$count(
    suggestions,
    and(eq(suggestions.userId, userId), eq(suggestions.kind, kind), isInLine),
  );

/** All that a text can change something for, or that can change a text of this kind. */
export const listUnsettled = (
  userId: string,
  kind: string,
): Promise<OpenSuggestion[]> =>
  listOpen(
    db(),
    and(
      eq(suggestions.userId, userId),
      eq(suggestions.kind, kind),
      inArray(suggestions.status, UNSETTLED),
    ),
  );

/** Returns the requests with nothing left in them, for `withdrawEmpty`. */
async function endUndecided(
  transaction: Transaction,
  which: ReturnType<typeof and>,
  status: SuggestionStatus,
): Promise<OneRequest[]> {
  const isOne = and(which, isUndecided);
  const { textDigest } = suggestions;
  const texts = await transaction
    .selectDistinct({ textDigest })
    .from(suggestions)
    .where(isOne)
    // Always in the same order, so two of these never wait for each other.
    .orderBy(textDigest);
  for (const each of texts) await lockText(transaction, each);
  const ended = await transaction
    .update(suggestions)
    .set({ status, encryptedChange: null, changedAt: now })
    .where(isOne)
    .returning();
  return emptyOf(transaction, ended);
}

/**
 * Ends what an agent still suggests, also what stands in line. What the owner
 * said yes to is still saved. The caller has locked the agent, so it can't
 * suggest more meanwhile.
 */
export const cancelSuggestions = (transaction: Transaction, agentId: string) =>
  endUndecided(transaction, eq(suggestions.agentId, agentId), "cancelled");

/** The same for all texts of one kind, when the site can't get to them any more. */
export const endSuggestionsFor = (
  transaction: Transaction,
  userId: string,
  kind: string,
) =>
  endUndecided(
    transaction,
    and(eq(suggestions.userId, userId), eq(suggestions.kind, kind)),
    "gone",
  );

/**
 * Ends what nobody has decided about and nobody can read any more: it would
 * count as waiting forever.
 */
const endUnreadable = (which: ReturnType<typeof and>): Promise<OneRequest[]> =>
  db().transaction(async (transaction) => {
    const rows = await transaction
      .select()
      .from(suggestions)
      .where(and(which, isUndecided));
    const unreadable = rows.filter(
      (row) =>
        row.encryptedChange !== null && !openChange(row, row.encryptedChange),
    );
    if (unreadable.length === 0) return [];
    const ids = unreadable.map(({ id }) => id);
    return endUndecided(transaction, inArray(suggestions.id, ids), "outdated");
  });

/** All of one agent's. Returns the requests with nothing left in them, for `withdrawEmpty`. */
export const endUnreadableOf = (by: Suggester) => endUnreadable(isBy(by));

/** All in one request. */
export const endUnreadableIn = (request: OneRequest) =>
  endUnreadable(isIn(request));

/** Deletes what's over for long enough. What the owner can still decide about stays for as long as it takes, here and in a pull request, and so does what stands in line, such as while they've paused all agents. */
export async function tidySuggestions(): Promise<void> {
  const { status, changedAt } = suggestions;
  await db()
    .update(suggestions)
    .set({ status: "failed", changedAt: now })
    .where(
      and(
        eq(status, "saving"),
        eq(suggestions.isAllowed, false),
        sql`${changedAt} < ${daysAgo(DAYS_TO_SAVE)}`,
      ),
    );
  await db()
    .delete(suggestions)
    .where(
      and(
        notInArray(status, [...OPEN, "proposed"]),
        sql`${changedAt} < ${daysAgo(DAYS_LISTED)}`,
      ),
    );
}
