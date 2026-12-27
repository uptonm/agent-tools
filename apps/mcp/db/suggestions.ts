import { randomUUID } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import { and, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { traceOf } from "../server/trace";
import { db } from "./client";
import { agents } from "./schema/agents";
import { type SuggestionStatus, suggestions } from "./schema/suggestions";
import { digestOf, openValues, sealValues } from "./sealed-values";
import { type SpecPullInput, saveSpecPull } from "./spec-pulls";

/** For each agent. */
const MOST_WAITING = 10;
/** Also for each agent, with those that replace its earlier ones. */
const MOST_AN_HOUR = 30;
/** An agent can ask in a loop, and a service such as GitHub only answers so often in an hour. */
const MINUTES_BETWEEN_LOOKS = 10;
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
}

export interface NewSuggestion extends TextPlace {
  readonly agentId: string;
  readonly change: SavedChange;
  readonly pull?: SpecPullInput;
}

/** One that's open: it waits, or the owner said yes and it isn't in the text yet. */
export interface OpenSuggestion extends NewSuggestion {
  /** Never fall back to a direct write if a bound draft can't be loaded. */
  readonly hasPull?: true;
  /** Compare the pinned base without fetching every linked PR in the inbox. */
  readonly pullBase?: string;
  readonly id: string;
  readonly request: string;
  readonly textDigest: string;
  readonly status: SuggestionStatus;
  readonly createdAt: Date;
  readonly approvedAt: Date | null;
  readonly agentName: string;
  readonly agentReturnsTo: string;
}

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];
type Row = typeof suggestions.$inferSelect;
type Names = Pick<Row, "id" | "userId" | "agentId" | "kind" | "textDigest">;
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

// A rollback must never treat a draft as a direct-save suggestion. The
// prefix selects the reader. The label also binds the format if the prefix
// is removed, so the legacy reader cannot open the payload either way.
const DRAFT_CHANGE = "spec-pull-v1";
const DRAFT_PREFIX = `${DRAFT_CHANGE}:`;
type Contents = "change" | "answer" | typeof DRAFT_CHANGE;

/** The agent and the text are part of it, so a row that somebody changed doesn't open. */
const labelOf = (
  { userId, id, agentId, kind, textDigest }: Names,
  what: Contents,
) => `${userId}/suggestion/${id}/${agentId}/${kind}/${textDigest}/${what}`;

/** A new text's name is an agent's own words too, so the place is as private as the change. */
function sealChange(
  names: Names,
  { place, change }: Pick<NewSuggestion, "place" | "change">,
  hasPull = false,
  pullBase?: string,
): string {
  const { before, after, section, why, base } = change;
  const sealed = sealValues(labelOf(names, hasPull ? DRAFT_CHANGE : "change"), {
    place,
    ...(before !== undefined && { before }),
    after,
    section,
    why,
    ...(base !== undefined && { base }),
    ...(hasPull && pullBase && { pullBase }),
  });
  return hasPull ? DRAFT_PREFIX + sealed : sealed;
}

/** Undefined for what nobody can read any more, such as after a change by hand or with another key. */
function open(row: Names, what: Contents, sealed: string) {
  try {
    return openValues(labelOf(row, what), sealed);
  } catch (error) {
    console.error(
      `A suggestion's ${what} can't be read, ${row.id}: ${traceOf(error)}`,
    );
    return undefined;
  }
}

function openChange(row: Names, sealed: string) {
  const draft = sealed.startsWith(DRAFT_PREFIX);
  const values = draft
    ? open(row, DRAFT_CHANGE, sealed.slice(DRAFT_PREFIX.length))
    : open(row, "change", sealed);
  if (!values) return undefined;
  const { place = "", before, after = "", section = "", why = "" } = values;
  return {
    place,
    change: { before, after, section, why, base: values.base },
    ...((draft || values.hasPull === "yes") && {
      hasPull: true as const,
      pullBase: values.pullBase,
    }),
  };
}

const textDigestOf = ({ userId, kind, place }: TextPlace): string =>
  digestOf("suggestions for", userId, kind, place);

/** The same for the same change by the same agent, whatever its reason. */
const changeDigestOf = ({
  agentId,
  change,
  pull,
  ...text
}: NewSuggestion): string =>
  digestOf(
    "suggestion",
    agentId,
    textDigestOf(text),
    change.section,
    change.before ?? null,
    change.after,
    ...(pull
      ? [String(pull.number), pull.baseSha, pull.headSha, pull.runId ?? null]
      : []),
  );

/** With what's in them. What was decided has nothing in it any more. One that can't be read is left out, so it never stops the others. */
async function listOpen(
  database: Pick<Transaction, "select">,
  condition: ReturnType<typeof and>,
): Promise<OpenSuggestion[]> {
  const rows = await database
    .select({
      row: suggestions,
      agentName: agents.name,
      agentReturnsTo: agents.returnsTo,
    })
    .from(suggestions)
    .innerJoin(agents, eq(agents.id, suggestions.agentId))
    .where(condition)
    .orderBy(suggestions.createdAt, suggestions.id);
  return rows.flatMap(({ row, ...agent }) => {
    const { encryptedChange: sealed } = row;
    const opened = sealed === null ? undefined : openChange(row, sealed);
    return opened ? { ...row, ...agent, ...opened } : [];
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

/** What an agent calls itself. */
export async function readAgentName(
  userId: string,
  agentId: string,
): Promise<string> {
  const [agent] = await db()
    .select({ name: agents.name })
    .from(agents)
    .where(and(eq(agents.id, agentId), eq(agents.userId, userId)));
  if (!agent) throw new ToolError("not_allowed", "There's no such agent.");
  return agent.name;
}

/** Only one of this request, whatever ID somebody comes with. */
const oneOf = (request: OneRequest, id: string) =>
  and(eq(suggestions.id, id), isIn(request));

/** With what came of it: the owner's sentence, or where a proposed one is. */
function toResult(row: Row): {
  status: SuggestionStatus;
  answer?: string;
  link?: string;
} {
  const { status, encryptedAnswer } = row;
  return {
    status,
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
 * Saves a suggestion in the request that `pick` finds for it among those that
 * wait for the same text. Undefined when it finds none, and then nothing is
 * saved. An agent has one suggestion in a request, so an earlier one is replaced.
 */
export async function addSuggestion(
  transaction: Transaction,
  suggestion: NewSuggestion,
  pick: (waiting: readonly OpenSuggestion[]) => string | undefined,
): Promise<
  { id: string; status: SuggestionStatus; isNew: boolean } | undefined
> {
  const { userId, agentId, kind } = suggestion;
  const textDigest = textDigestOf(suggestion);
  // One at a time for each agent. Otherwise two could both be the last that fits.
  const [agent] = await transaction
    .select({ disconnectedAt: agents.disconnectedAt })
    .from(agents)
    .where(and(eq(agents.id, agentId), eq(agents.userId, userId)))
    .for("no key update");
  // Meanwhile. Saved now, it would still be there when the agent is let back in.
  if (!agent || agent.disconnectedAt) {
    throw new ToolError("not_allowed", "The owner disconnected this agent.");
  }
  await lockText(transaction, { textDigest });

  const digest = changeDigestOf(suggestion);
  const [same] = await transaction
    .select({ id: suggestions.id, status: suggestions.status })
    .from(suggestions)
    .where(
      and(
        eq(suggestions.agentId, agentId),
        eq(suggestions.digest, digest),
        or(
          inArray(suggestions.status, ["waiting", "saving"]),
          // Until the agent has heard it, the owner's answer still counts.
          and(
            inArray(suggestions.status, [
              ...(["saved", "proposed", "denied"] as const),
              ...(["reworded", "closed"] as const),
            ]),
            isNull(suggestions.fetchedAt),
          ),
        ),
      ),
    )
    .limit(1);
  if (same) return { ...same, isNew: false };

  const request = pick(
    await listOpen(
      transaction,
      and(
        eq(suggestions.textDigest, textDigest),
        eq(suggestions.status, "waiting"),
      ),
    ),
  );
  if (!request) return undefined;
  const lately = await transaction.$count(
    suggestions,
    and(
      eq(suggestions.agentId, agentId),
      sql`${suggestions.createdAt} > now() - interval '1 hour'`,
    ),
  );
  if (lately >= MOST_AN_HOUR) {
    throw new ToolError(
      "rate_limited",
      `You've made ${MOST_AN_HOUR} suggestions in the last hour, so this one wasn't saved. Try again later.`,
    );
  }
  await transaction
    .update(suggestions)
    .set({ status: "replaced", encryptedChange: null, changedAt: now })
    .where(
      and(
        eq(suggestions.request, request),
        eq(suggestions.agentId, agentId),
        eq(suggestions.status, "waiting"),
      ),
    );
  const waiting = await transaction.$count(
    suggestions,
    and(eq(suggestions.agentId, agentId), eq(suggestions.status, "waiting")),
  );
  if (waiting >= MOST_WAITING) {
    throw new ToolError(
      "rate_limited",
      "The owner still has too many of your suggestions to decide about, so this one wasn't saved. Wait until they have decided.",
    );
  }
  const names = { id: randomUUID(), userId, agentId, kind, textDigest };
  await transaction.insert(suggestions).values({
    ...names,
    request,
    digest,
    encryptedChange: sealChange(
      names,
      suggestion,
      !!suggestion.pull,
      suggestion.pull?.baseSha,
    ),
  });
  if (suggestion.pull) {
    await saveSpecPull(
      { ...suggestion.pull, userId, agentId, suggestionId: names.id },
      transaction,
    );
  }
  return { id: names.id, status: "waiting", isNew: true };
}

/** The same in a transaction of its own. */
export const joinRequest = (
  suggestion: NewSuggestion,
  pick: (waiting: readonly OpenSuggestion[]) => string | undefined,
) =>
  db().transaction((transaction) =>
    addSuggestion(transaction, suggestion, pick),
  );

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
  chosen: Names & Pick<OpenSuggestion, "hasPull" | "pullBase">,
  next?: Pick<NewSuggestion, "place" | "change">,
): Promise<Date | undefined> =>
  db().transaction(async (transaction) => {
    await lockText(transaction, chosen);
    const noted = await transaction
      .update(suggestions)
      .set({
        status: "saving",
        ...(next && {
          encryptedChange: sealChange(
            chosen,
            next,
            chosen.hasPull,
            chosen.pullBase,
          ),
        }),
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
 */
export async function noteSaved({
  id,
  ...suggestion
}: Names & Pick<Row, "request">): Promise<void> {
  await db().transaction(async (transaction) => {
    await lockText(transaction, suggestion);
    await transaction
      .update(suggestions)
      .set({
        status: "saved",
        encryptedChange: null,
        encryptedAnswer: null,
        changedAt: now,
      })
      .where(eq(suggestions.id, id));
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
  statuses: SuggestionStatus[],
  status: Over = "outdated",
): Promise<OneRequest[]> {
  const ids = outdated.map(({ id }) => id);
  return transaction
    .update(suggestions)
    .set({ status, encryptedChange: null, changedAt: now })
    .where(
      and(inArray(suggestions.id, ids), inArray(suggestions.status, statuses)),
    )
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
    await markOutdated(transaction, outdated, ["waiting"]);
  });
}

/** One that the owner said yes to, that surely isn't in the text, and that no longer fits it. */
export const noteTooLate = (chosen: Names): Promise<void> =>
  db().transaction(async (transaction) => {
    await lockText(transaction, chosen);
    await markOutdated(transaction, [chosen], CHOSEN);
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
export async function fetchOutcome(kind: string, agentId: string, id: string) {
  const { fetchedAt } = suggestions;
  const isOver = notInArray(suggestions.status, OPEN);
  const [row] = await db()
    .update(suggestions)
    .set({
      fetchedAt: sql`case when ${isOver} then coalesce(${fetchedAt}, now()) end`,
    })
    .where(
      and(
        eq(suggestions.id, id),
        eq(suggestions.agentId, agentId),
        eq(suggestions.kind, kind),
      ),
    )
    .returning();
  return (
    row && { userId: row.userId, request: row.request, result: toResult(row) }
  );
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

/** One of an agent's own that still waits, or that the owner said yes to and that wasn't in the text so far. */
export async function findOwnOpen(
  kind: string,
  agentId: string,
  id: string,
): Promise<OpenSuggestion | undefined> {
  const [own] = await listOpen(
    db(),
    and(
      eq(suggestions.id, id),
      eq(suggestions.agentId, agentId),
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
    const waiting: SuggestionStatus[] = ["waiting"];
    return emptyOf(
      transaction,
      await markOutdated(transaction, outdated, waiting, status),
    );
  });
}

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
async function endWaiting(
  transaction: Transaction,
  which: ReturnType<typeof and>,
  status: SuggestionStatus,
): Promise<OneRequest[]> {
  const isWaiting = and(which, eq(suggestions.status, "waiting"));
  const { textDigest } = suggestions;
  const texts = await transaction
    .selectDistinct({ textDigest })
    .from(suggestions)
    .where(isWaiting)
    // Always in the same order, so two of these never wait for each other.
    .orderBy(textDigest);
  for (const each of texts) await lockText(transaction, each);
  const ended = await transaction
    .update(suggestions)
    .set({ status, encryptedChange: null, changedAt: now })
    .where(isWaiting)
    .returning();
  return emptyOf(transaction, ended);
}

/**
 * Ends what an agent still suggests. What the owner said yes to is still
 * saved. The caller has locked the agent, so it can't suggest more meanwhile.
 */
export const cancelSuggestions = (transaction: Transaction, agentId: string) =>
  endWaiting(transaction, eq(suggestions.agentId, agentId), "cancelled");

/** The same for all texts of one kind, when the site can't get to them any more. */
export const endSuggestionsFor = (
  transaction: Transaction,
  userId: string,
  kind: string,
) =>
  endWaiting(
    transaction,
    and(eq(suggestions.userId, userId), eq(suggestions.kind, kind)),
    "gone",
  );

/**
 * Ends what waits and can't be read any more: nobody can decide about it, and
 * it would count as waiting forever. All of one agent's, or all in one request.
 */
export const endUnreadable = (
  of: Pick<Row, "agentId"> | OneRequest,
): Promise<OneRequest[]> =>
  db().transaction(async (transaction) => {
    const rows = await transaction
      .select()
      .from(suggestions)
      .where(
        and(
          "agentId" in of ? eq(suggestions.agentId, of.agentId) : isIn(of),
          eq(suggestions.status, "waiting"),
        ),
      );
    const unreadable = rows.filter(
      (row) =>
        row.encryptedChange !== null && !openChange(row, row.encryptedChange),
    );
    if (unreadable.length === 0) return [];
    const ids = unreadable.map(({ id }) => id);
    return endWaiting(transaction, inArray(suggestions.id, ids), "outdated");
  });

/** Deletes what's over for long enough. What the owner can still decide about stays for as long as it takes, here and in a pull request. */
export async function tidySuggestions(): Promise<void> {
  const { status, changedAt } = suggestions;
  await db()
    .update(suggestions)
    .set({ status: "failed", changedAt: now })
    .where(
      and(eq(status, "saving"), sql`${changedAt} < ${daysAgo(DAYS_TO_SAVE)}`),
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
