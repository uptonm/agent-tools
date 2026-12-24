import { createHmac, randomUUID } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import { and, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { settings } from "../server/settings";
import { db } from "./client";
import { type Transaction, withdrawDecision } from "./decisions";
import { hashOf } from "./hash";
import { agents } from "./schema/agents";
import { type SuggestionStatus, suggestions } from "./schema/suggestions";
import { openValues, sealValues } from "./sealed-values";

/** For each agent. */
const MOST_WAITING = 10;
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
  /** The section it's in, and `isOnly` when no other section has the same paragraph. */
  readonly section: string;
  readonly isOnly: boolean;
  /** The agent's own words. */
  readonly why: string;
}

export interface NewSuggestion extends TextPlace {
  readonly agentId: string;
  readonly change: SavedChange;
}

/** What was about to be saved, to find out later whether it was. */
export interface Attempt {
  /** The hash of the whole text as it was going to be. */
  readonly result: string;
  /** How often the paragraph was there before: the new one, or the old one if it only goes. */
  readonly times: number;
}

/** Whether a text is exactly what was about to be saved. */
export const isResultOf = ({ result }: Attempt, text: string) =>
  hashOf(text) === result;

/** One that's open: it waits, or the owner said yes and it isn't in the text yet. */
export interface OpenSuggestion extends NewSuggestion {
  readonly id: string;
  readonly request: string;
  readonly status: SuggestionStatus;
  readonly attempt: Attempt | undefined;
  readonly createdAt: Date;
  readonly agentName: string;
  readonly agentReturnsTo: string;
}

type Row = typeof suggestions.$inferSelect;
type Names = Pick<Row, "id" | "userId" | "agentId" | "kind" | "place">;

const now = sql`now()`;
const daysAgo = (days: number) => sql`now() - ${`${days} days`}::interval`;

/** The agent and the text are part of it, so a row that somebody changed doesn't open. */
const labelOf = (
  { userId, id, agentId, kind, place }: Names,
  what: "change" | "answer",
) => `${userId}/suggestion/${id}/${agentId}/${kind}/${place}/${what}`;

function sealChange(names: Names, change: SavedChange): string {
  const { before, after, section, isOnly, why } = change;
  return sealValues(labelOf(names, "change"), {
    ...(before !== undefined && { before }),
    after,
    section,
    ...(isOnly && { isOnly: "yes" }),
    why,
  });
}

function openChange(row: Names, sealed: string): SavedChange {
  const {
    before,
    after = "",
    section = "",
    isOnly,
    why = "",
  } = openValues(labelOf(row, "change"), sealed);
  return { before, after, section, isOnly: isOnly === "yes", why };
}

/** The same for the same change by the same agent, whatever its reason. */
const digestOf = ({ agentId, kind, place, change }: NewSuggestion): string =>
  createHmac("sha256", settings().KEY_ENCRYPTION_KEY)
    .update(
      JSON.stringify([
        "suggestion",
        agentId,
        kind,
        place,
        change.section,
        change.before ?? null,
        change.after,
      ]),
    )
    .digest("base64url");

const isAbout = ({ userId, kind, place }: TextPlace) =>
  and(
    eq(suggestions.userId, userId),
    eq(suggestions.kind, kind),
    eq(suggestions.place, place),
  );

/** With what's in them. What was decided has nothing in it any more. */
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
  return rows.flatMap(({ row, ...agent }) =>
    row.encryptedChange === null
      ? []
      : {
          ...row,
          ...agent,
          change: openChange(row, row.encryptedChange),
          attempt: row.attempt
            ? (JSON.parse(row.attempt) as Attempt)
            : undefined,
        },
  );
}

/** All that the owner decides about at once, in the order they came in. */
export const listRequest = (
  userId: string,
  kind: string,
  request: string,
): Promise<OpenSuggestion[]> =>
  listOpen(
    db(),
    and(
      eq(suggestions.userId, userId),
      eq(suggestions.kind, kind),
      eq(suggestions.request, request),
    ),
  );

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

/** One that has nothing in it any more has a status still. */
export async function readStatus(
  userId: string,
  id: string,
): Promise<SuggestionStatus | undefined> {
  const [row] = await db()
    .select({ status: suggestions.status })
    .from(suggestions)
    .where(and(eq(suggestions.id, id), eq(suggestions.userId, userId)));
  return row?.status;
}

/**
 * Until the transaction ends, nobody else changes what's suggested for this
 * text. Whatever ends one that waits needs this. Otherwise another one could
 * join it at that moment, and nobody would ask the owner about that one.
 */
async function lockPlace(
  transaction: Transaction,
  { userId, kind, place }: TextPlace,
): Promise<void> {
  const lock = `suggestions/${userId}/${kind}/${place}`;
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
  const { userId, agentId, kind, place, change } = suggestion;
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
  await lockPlace(transaction, suggestion);

  const digest = digestOf(suggestion);
  const [same] = await transaction
    .select({ id: suggestions.id, status: suggestions.status })
    .from(suggestions)
    .where(
      and(
        isAbout(suggestion),
        eq(suggestions.agentId, agentId),
        eq(suggestions.digest, digest),
        or(
          inArray(suggestions.status, ["waiting", "saving"]),
          // Until the agent has heard it, the owner's answer still counts.
          and(
            inArray(suggestions.status, ["saved", "denied"]),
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
      and(isAbout(suggestion), eq(suggestions.status, "waiting")),
    ),
  );
  if (!request) return undefined;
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
  const names = { id: randomUUID(), userId, agentId, kind, place };
  await transaction.insert(suggestions).values({
    ...names,
    request,
    digest,
    encryptedChange: sealChange(names, change),
  });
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
 * Puts all that still wait in a request into another one. With the lock, one
 * that comes at this moment moves too, or already joins the other request.
 */
export async function moveWaiting(
  transaction: Transaction,
  from: TextPlace & Pick<Row, "request">,
  request: string,
): Promise<void> {
  await lockPlace(transaction, from);
  await transaction
    .update(suggestions)
    .set({ request })
    .where(
      and(
        eq(suggestions.request, from.request),
        eq(suggestions.status, "waiting"),
      ),
    );
}

/** The one that the owner said yes to, before anything else happens. */
export async function noteChosen(chosen: Names): Promise<void> {
  await db().transaction(async (transaction) => {
    await lockPlace(transaction, chosen);
    await transaction
      .update(suggestions)
      .set({ status: "saving", changedAt: now })
      .where(
        and(eq(suggestions.id, chosen.id), eq(suggestions.status, "waiting")),
      );
  });
}

/** Before each time that it's saved. False when it can't be any more. */
export async function noteAttempt(
  id: string,
  { text, times }: { readonly text: string; readonly times: number },
): Promise<boolean> {
  const attempt: Attempt = { result: hashOf(text), times };
  const noted = await db()
    .update(suggestions)
    .set({
      status: "saving",
      attempt: JSON.stringify(attempt),
      changedAt: now,
    })
    .where(
      and(
        eq(suggestions.id, id),
        inArray(suggestions.status, ["waiting", "saving", "failed"]),
      ),
    )
    .returning({ id: suggestions.id });
  return noted.length > 0;
}

/** It's in the text, so no other one for the same paragraph fits any more. */
export async function noteSaved({
  id,
  ...suggestion
}: Pick<
  OpenSuggestion,
  "id" | "userId" | "kind" | "place" | "request"
>): Promise<void> {
  await db().transaction(async (transaction) => {
    await lockPlace(transaction, suggestion);
    await transaction
      .update(suggestions)
      .set({ status: "saved", encryptedChange: null, changedAt: now })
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

/** The owner said yes, and it can't be saved. It stays readable, in case they try again. */
export async function noteFailed(id: string): Promise<void> {
  await db()
    .update(suggestions)
    .set({ status: "failed", changedAt: now })
    .where(and(eq(suggestions.id, id), eq(suggestions.status, "saving")));
}

/** They don't try again. */
export async function noteDropped(ids: readonly string[]): Promise<void> {
  await db()
    .update(suggestions)
    .set({ status: "failed", encryptedChange: null, changedAt: now })
    .where(
      and(
        inArray(suggestions.id, [...ids]),
        inArray(suggestions.status, ["saving", "failed"]),
      ),
    );
}

/** With the lock. */
async function markOutdated(
  transaction: Transaction,
  outdated: readonly Names[],
): Promise<void> {
  const ids = outdated.map(({ id }) => id);
  await transaction
    .update(suggestions)
    .set({ status: "outdated", encryptedChange: null, changedAt: now })
    .where(
      and(
        inArray(suggestions.id, ids),
        inArray(suggestions.status, ["waiting", "saving", "failed"]),
      ),
    );
}

/** Because the text has changed. Also one that the owner said yes to. */
export async function noteOutdated(
  place: TextPlace,
  outdated: readonly Names[],
): Promise<void> {
  if (outdated.length === 0) return;
  await db().transaction(async (transaction) => {
    await lockPlace(transaction, place);
    await markOutdated(transaction, outdated);
  });
}

/** The owner's no to one request, with their own sentence if they wrote one. */
export async function noteDenied(
  denied: readonly Names[],
  answer: string | undefined,
): Promise<void> {
  const [first] = denied;
  if (!first) return;
  await db().transaction(async (transaction) => {
    await lockPlace(transaction, first);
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

/** What came of an agent's own suggestion. Notes that it heard it, once it's over. */
export async function fetchOutcome(
  kind: string,
  agentId: string,
  id: string,
): Promise<
  { status: SuggestionStatus; answer: string | undefined } | undefined
> {
  const isOwn = and(
    eq(suggestions.id, id),
    eq(suggestions.agentId, agentId),
    eq(suggestions.kind, kind),
  );
  const [row] = await db().select().from(suggestions).where(isOwn);
  if (!row) return undefined;
  const { status, encryptedAnswer } = row;
  await db()
    .update(suggestions)
    .set({ fetchedAt: now })
    .where(
      and(
        isOwn,
        isNull(suggestions.fetchedAt),
        notInArray(suggestions.status, ["waiting", "saving"]),
      ),
    );
  return {
    status,
    answer: encryptedAnswer
      ? openValues(labelOf(row, "answer"), encryptedAnswer).answer
      : undefined,
  };
}

/** One of an agent's own that still waits. */
export async function findOwnWaiting(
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
      eq(suggestions.status, "waiting"),
    ),
  );
  return own;
}

/** Takes a decision away once nothing in it is open. Only with the lock, or one could join it meanwhile. */
async function withdrawEmpty(
  transaction: Transaction,
  { userId, kind, request }: Pick<Row, "userId" | "kind" | "request">,
): Promise<void> {
  const open = await transaction.$count(
    suggestions,
    and(
      eq(suggestions.request, request),
      inArray(suggestions.status, ["waiting", "saving", "failed"]),
    ),
  );
  if (open === 0) await withdrawDecision(userId, kind, request, transaction);
}

/** Ends those for one text that no longer fit, while the owner isn't looking. */
export async function endOutdated(
  place: TextPlace,
  outdated: readonly OpenSuggestion[],
): Promise<void> {
  if (outdated.length === 0) return;
  await db().transaction(async (transaction) => {
    await lockPlace(transaction, place);
    await markOutdated(transaction, outdated);
    for (const suggestion of outdated) {
      await withdrawEmpty(transaction, suggestion);
    }
  });
}

/** All that still waits for one text. */
export const listWaiting = (place: TextPlace): Promise<OpenSuggestion[]> =>
  listOpen(db(), and(isAbout(place), eq(suggestions.status, "waiting")));

/**
 * Ends what an agent still suggests. What the owner said yes to is still
 * saved. The caller has locked the agent, so it can't suggest more meanwhile.
 */
export async function cancelSuggestions(
  transaction: Transaction,
  agentId: string,
): Promise<void> {
  const isWaiting = and(
    eq(suggestions.agentId, agentId),
    eq(suggestions.status, "waiting"),
  );
  const { userId, kind, place } = suggestions;
  const places = await transaction
    .selectDistinct({ userId, kind, place })
    .from(suggestions)
    .where(isWaiting)
    // Always in the same order, so two of these never wait for each other.
    .orderBy(userId, kind, place);
  for (const each of places) await lockPlace(transaction, each);
  const cancelled = await transaction
    .update(suggestions)
    .set({ status: "cancelled", encryptedChange: null, changedAt: now })
    .where(isWaiting)
    .returning();
  for (const row of cancelled) await withdrawEmpty(transaction, row);
}

/** Deletes what's over for long enough. One that waits stays for as long as it takes. */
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
        notInArray(status, ["waiting", "saving"]),
        sql`${changedAt} < ${daysAgo(DAYS_LISTED)}`,
      ),
    );
}
