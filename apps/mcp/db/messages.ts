import { createHmac } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import { and, desc, eq, gt, isNotNull, ne, or, sql } from "drizzle-orm";
import { settings } from "../server/settings";
import { agentIdentity, displayName, profileJoin } from "./agent-profiles";
import { db } from "./client";
import { agentProfiles } from "./schema/agent-profiles";
import { agents } from "./schema/agents";
import { type MessageStatus, messagesToOwner } from "./schema/messages";
import { openValues, sealValues } from "./sealed-values";
import type { OneRequest } from "./suggestions";

/** What an agent sends one with. Without it, nothing of its own waits any more. */
export const ASK_TOOL = "messages_ask_owner";

/** For each agent, as with approvals. */
const MOST_WAITING = 10;
/** Once it's over. As long as an approval, and the activity log. */
const DAYS_LISTED = 30;
/** Newest first, after those that still wait. */
const MOST_LISTED = 50;

/** Which agent sends it, and to whom. */
export interface Sender {
  readonly userId: string;
  readonly agentId: string;
}

/** The agent's own words. */
export interface MessageWords {
  /** One line, which the notification has too. */
  readonly text: string;
  /** More about it, which only the page shows. */
  readonly steps?: string;
  /** What the owner can pick from. Empty for a task. */
  readonly answers: readonly string[];
}

/** What the owner said to a question, or why they won't do a task. With neither, none of the answers fit, or they gave no reason. */
export interface MessageAnswer {
  /** One of its answers. */
  readonly picked?: string;
  /** The owner's own words. */
  readonly wrote?: string;
}

export interface NewMessage extends Sender, MessageWords {
  readonly id: string;
  readonly kind: string;
  readonly digest: string;
}

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];
type Row = typeof messagesToOwner.$inferSelect;
type Names = Pick<Row, "id" | "userId" | "agentId" | "kind">;

const now = sql`now()`;
const monthAgo = sql`now() - ${`${DAYS_LISTED} days`}::interval`;

/** The agent is part of it, so a row that somebody changed doesn't open. */
const labelOf = (
  { userId, id, agentId, kind }: Names,
  what: "words" | "answer",
) => `${userId}/message/${id}/${agentId}/${kind}/${what}`;

/** Each answer under its number, because sealed values are flat. */
function sealWords(names: Names, { text, steps, answers }: MessageWords) {
  return sealValues(labelOf(names, "words"), {
    text,
    ...(steps !== undefined && { steps }),
    ...Object.fromEntries(answers.map((each, at) => [`answer${at}`, each])),
  });
}

function openWords(row: Row): MessageWords {
  const {
    text = "",
    steps,
    ...answers
  } = openValues(labelOf(row, "words"), row.encryptedWords);
  return {
    text,
    ...(steps !== undefined && { steps }),
    answers: Object.keys(answers)
      .sort()
      .map((name) => answers[name] ?? ""),
  };
}

const openAnswer = (row: Row): MessageAnswer =>
  row.encryptedAnswer === null
    ? {}
    : openValues(labelOf(row, "answer"), row.encryptedAnswer);

/** The same for the same words from the same agent. Without the key, nobody can try out what they were. */
export const digestOf = (
  { agentId }: Sender,
  { text, steps, answers }: MessageWords,
): string =>
  createHmac("sha256", settings().KEY_ENCRYPTION_KEY)
    .update(
      JSON.stringify(["message", agentId, text, steps ?? null, ...answers]),
    )
    .digest("base64url");

/** What an agent calls itself. */
export async function readSender({ userId, agentId }: Sender) {
  const agent = await agentIdentity(userId, agentId);
  if (!agent) throw new ToolError("not_allowed", "There's no such agent.");
  return agent;
}

/** Saves one together with its decision. Throws when the agent has too many waiting, and then neither is saved. */
export async function saveMessage(
  transaction: Transaction,
  message: NewMessage,
  status: "waiting" | "recorded" = "waiting",
): Promise<void> {
  const { id, userId, agentId, kind, digest } = message;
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
  const waiting =
    status === "waiting"
      ? await transaction.$count(
          messagesToOwner,
          and(
            eq(messagesToOwner.agentId, agentId),
            eq(messagesToOwner.status, "waiting"),
          ),
        )
      : 0;
  if (waiting >= MOST_WAITING) {
    throw new ToolError(
      "rate_limited",
      `${MOST_WAITING} of your messages still wait for the owner, so this one wasn't sent. Send it again once they've seen to some of those.`,
    );
  }
  const names = { id, userId, agentId, kind };
  await transaction.insert(messagesToOwner).values({
    ...names,
    status,
    digest,
    encryptedWords: sealWords(names, message),
  });
}

/** One message, for the owner. */
export interface SavedMessage extends Names, MessageWords {
  readonly digest: string;
  readonly status: MessageStatus;
  readonly agentName: string;
  readonly agentSignInName: string;
  readonly agentPicture: string | null;
  readonly agentReturnsTo: string;
  readonly isDisconnected: boolean;
}

const one = ({ userId, id }: Pick<Row, "userId" | "id">) =>
  and(eq(messagesToOwner.id, id), eq(messagesToOwner.userId, userId));

/** Throws when it can't be read. */
export async function readMessage(
  message: Pick<Row, "userId" | "id">,
): Promise<SavedMessage | undefined> {
  const [found] = await db()
    .select({
      row: messagesToOwner,
      agentName: displayName,
      agentSignInName: agents.name,
      agentPicture: agentProfiles.picture,
      agentReturnsTo: agents.returnsTo,
      isDisconnected: isNotNull(agents.disconnectedAt).mapWith(Boolean),
    })
    .from(messagesToOwner)
    .innerJoin(agents, eq(agents.id, messagesToOwner.agentId))
    .leftJoin(agentProfiles, profileJoin)
    .where(one(message));
  if (!found) return undefined;
  const { row, ...agent } = found;
  const { id, userId, agentId, kind, digest, status } = row;
  return {
    id,
    userId,
    agentId,
    kind,
    digest,
    status,
    ...agent,
    ...openWords(row),
  };
}

/** The old task messages that might only be acknowledgments. */
export const waitingMessages = (kind: string) =>
  db()
    .select({ userId: messagesToOwner.userId, id: messagesToOwner.id })
    .from(messagesToOwner)
    .where(
      and(
        eq(messagesToOwner.kind, kind),
        eq(messagesToOwner.status, "waiting"),
      ),
    );

/** Moves a message out of Waiting alongside its decision, if neither has been answered. */
export async function markMessageRecorded(
  transaction: Transaction,
  message: Pick<Row, "id" | "userId">,
): Promise<boolean> {
  const [recorded] = await transaction
    .update(messagesToOwner)
    .set({ status: "recorded", changedAt: now })
    .where(and(one(message), eq(messagesToOwner.status, "waiting")))
    .returning({ id: messagesToOwner.id });
  return recorded !== undefined;
}

/** Notes what came of one, once. What came of it first stays. */
export async function endMessage(
  names: Names,
  status: Exclude<MessageStatus, "waiting">,
  { picked, wrote }: MessageAnswer = {},
): Promise<void> {
  const answer = {
    ...(picked !== undefined && { picked }),
    ...(wrote !== undefined && { wrote }),
  };
  await db()
    .update(messagesToOwner)
    .set({
      status,
      encryptedAnswer:
        status === "answered" || status === "declined"
          ? sealValues(labelOf(names, "answer"), answer)
          : null,
      changedAt: now,
    })
    .where(and(one(names), eq(messagesToOwner.status, "waiting")));
}

/**
 * Ends what an agent still asks. The caller has locked the agent, so it can't
 * ask more meanwhile. Returns what leaves Approvals with it, for `withdrawEmpty`.
 */
export function cancelMessages(
  transaction: Transaction,
  agentId: string,
): Promise<OneRequest[]> {
  const { userId, kind, digest, status } = messagesToOwner;
  return transaction
    .update(messagesToOwner)
    .set({ status: "ended", changedAt: now })
    .where(and(eq(messagesToOwner.agentId, agentId), eq(status, "waiting")))
    .returning({ userId, kind, request: digest });
}

/** One of an agent's own messages, and what came of it. */
export interface SentMessage extends MessageWords, MessageAnswer {
  readonly id: string;
  readonly digest: string;
  readonly status: MessageStatus;
  readonly createdAt: Date;
  readonly changedAt: Date;
}

/** What this agent sent and nobody else, first what still waits, then the newest. */
export async function listSent({
  userId,
  agentId,
}: Sender): Promise<SentMessage[]> {
  const { status, createdAt, changedAt } = messagesToOwner;
  const rows = await db()
    .select()
    .from(messagesToOwner)
    .where(
      and(
        eq(messagesToOwner.userId, userId),
        eq(messagesToOwner.agentId, agentId),
        or(eq(status, "waiting"), gt(changedAt, monthAgo)),
      ),
    )
    .orderBy(desc(eq(status, "waiting")), desc(createdAt))
    .limit(MOST_LISTED);
  return rows.map((row) => ({
    id: row.id,
    digest: row.digest,
    status: row.status,
    createdAt: row.createdAt,
    changedAt: row.changedAt,
    ...openWords(row),
    ...openAnswer(row),
  }));
}

/** Deletes what's over for a month. What still waits stays for as long as it takes. */
export async function tidyMessages(): Promise<void> {
  const { status, changedAt } = messagesToOwner;
  await db()
    .delete(messagesToOwner)
    .where(and(ne(status, "waiting"), sql`${changedAt} < ${monthAgo}`));
}

/** Ends the sender's exact message alongside its decision, keeping the original words. */
export async function retireMessage(
  transaction: Transaction,
  message: Pick<Row, "userId" | "agentId" | "id" | "digest">,
  status: "withdrawn" | "superseded",
) {
  const [saved] = await transaction
    .update(messagesToOwner)
    .set({ status, changedAt: now })
    .where(
      and(
        one(message),
        eq(messagesToOwner.agentId, message.agentId),
        eq(messagesToOwner.digest, message.digest),
        eq(messagesToOwner.status, "waiting"),
      ),
    )
    .returning({ id: messagesToOwner.id });
  if (!saved)
    throw new ToolError("invalid_input", "The message no longer waits.");
}
