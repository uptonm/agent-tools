import { isDeepStrictEqual } from "node:util";
import { ToolError } from "@agent-tools/internal";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./client";
import { runs } from "./schema/queue";
import { specPulls, specReviews } from "./schema/spec-pulls";
import { type SuggestionStatus, suggestions } from "./schema/suggestions";
import { digestOf, openValues, sealValues } from "./sealed-values";

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];
const revision = z.string().regex(/^[a-f0-9]{40}$/);
const pullInfo = z.object({
  repoId: z.int().positive(),
  path: z.string().min(1),
  number: z.int().positive(),
  headSha: revision,
  baseSha: revision,
  branch: z.string().min(1),
  url: z
    .string()
    .regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/),
  runId: z.uuid().optional(),
});
export type SpecPullInput = z.infer<typeof pullInfo>;
type Author = { userId: string; agentId: string; suggestionId: string };
export type SpecPull = SpecPullInput &
  Author & { requestId: string; workerRun?: string; status: SuggestionStatus };

const pullLabel = ({ userId, agentId, suggestionId }: Author) =>
  `${userId}/spec-pull/${suggestionId}/${agentId}`;

const stale = () =>
  new ToolError(
    "invalid_input",
    "The proposal or reviewed version changed. Reopen the change before reviewing it.",
  );

const choice = (userId: string, suggestionId: string) =>
  and(
    eq(suggestions.id, suggestionId),
    eq(suggestions.userId, userId),
    eq(suggestions.kind, "specs"),
  );

/** Legacy reads remain available during rollout. Never swallow a write
 * failure, a decryption error, or a missing binding required by a choice. */
function beforeMigration(error: unknown): [] {
  if (error instanceof Error && Object(error.cause).code === "42P01") return [];
  throw error;
}

/** A draft must not be published when this deploy cannot yet save its link. */
export async function requireSpecPullStorage() {
  const {
    rows: [found],
  } = await db().execute<{ ready: boolean }>(sql`
    select to_regclass('public.spec_pulls') is not null
       and to_regclass('public.spec_reviews') is not null as ready
  `);
  if (!found?.ready)
    throw new ToolError(
      "not_allowed",
      "This installation needs the spec proposal database migration before it can open draft pull requests.",
    );
}

/** The originating agent comes from this suggestion, never the first agent on its decision. */
export async function findSpecPull(
  userId: string,
  suggestionId: string,
  database: Pick<Transaction, "select"> = db(),
): Promise<SpecPull | undefined> {
  const [found] = await database
    .select({
      requestId: suggestions.request,
      agentId: suggestions.agentId,
      status: suggestions.status,
      encryptedPull: specPulls.encryptedPull,
    })
    .from(suggestions)
    .innerJoin(specPulls, eq(suggestions.id, specPulls.suggestionId))
    .where(choice(userId, suggestionId))
    .catch((error) => {
      if (database !== db()) throw error;
      return beforeMigration(error);
    });
  if (!found) return;
  const { agentId, requestId, encryptedPull } = found;
  const author = { userId, suggestionId, agentId };
  const { pull = "", workerRun } = openValues(pullLabel(author), encryptedPull);
  return {
    ...pullInfo.parse(JSON.parse(pull)),
    ...author,
    requestId,
    status: found.status,
    ...(workerRun && { workerRun }),
  };
}

/** Called inside addSuggestion. A failed binding rolls back both the question and the choice. */
export async function saveSpecPull(
  source: SpecPullInput & Author,
  transaction: Transaction,
): Promise<SpecPull> {
  const { userId, agentId, suggestionId } = source;
  const author = { userId, agentId, suggestionId };
  const pull = pullInfo.parse(source);
  const [row] = await transaction
    .select({
      requestId: suggestions.request,
      textDigest: suggestions.textDigest,
    })
    .from(suggestions)
    .where(
      and(
        choice(userId, suggestionId),
        eq(suggestions.agentId, agentId),
        eq(suggestions.status, "waiting"),
      ),
    )
    .for("no key update");
  if (
    !row ||
    row.textDigest !==
      digestOf(
        "suggestions for",
        userId,
        "specs",
        `${pull.repoId}/${pull.path}`,
      ) ||
    !pull.url.endsWith(`/pull/${pull.number}`)
  )
    throw stale();
  const existing = await findSpecPull(userId, suggestionId, transaction);
  if (existing) {
    if (!isDeepStrictEqual(pullInfo.parse(existing), pull)) throw stale();
    return existing;
  }
  let workerRun: string | undefined;
  if (pull.runId) {
    const [run] = await transaction
      .select({ worker: runs.workerRun })
      .from(runs)
      .where(
        and(
          eq(runs.id, pull.runId),
          eq(runs.userId, userId),
          eq(runs.agentId, agentId),
          isNotNull(runs.workerRun),
          isNull(runs.endedAt),
          inArray(runs.state, ["works", "asks"]),
        ),
      )
      .for("share");
    if (!run?.worker)
      throw new ToolError(
        "not_allowed",
        "Only an active run belonging to this agent can receive feedback.",
      );
    workerRun = run.worker;
  }
  await transaction.insert(specPulls).values({
    suggestionId,
    encryptedPull: sealValues(pullLabel(author), {
      pull: JSON.stringify(pull),
      ...(workerRun && { workerRun }),
    }),
  });
  return {
    ...pull,
    ...author,
    requestId: row.requestId,
    status: "waiting",
    ...(workerRun && { workerRun }),
  };
}

export interface SpecReviewBatch {
  userId: string;
  requestId: string;
  suggestionId: string;
  version: string;
  headSha: string;
  batchId: string;
  digest: string;
}
export interface SpecReviewReceipt {
  reviewId: number;
  url: string;
}
type Published = SpecReviewBatch & SpecReviewReceipt;
type Review = typeof specReviews.$inferSelect;
const reviewLabel = (author: Author, key: string) =>
  `${pullLabel(author)}/review/${key}`;
function readReceipt(author: Author, row: Review): Published {
  const { receipt = "" } = openValues(
    reviewLabel(author, row.batchKey),
    row.encryptedReceipt,
  );
  return JSON.parse(receipt);
}

const receiptOf = ({
  reviewId,
  url,
}: SpecReviewReceipt): SpecReviewReceipt => ({ reviewId, url });

/** A durable link in the sender's own outcome, even without an active worker. */
export async function listSpecReviews(
  userId: string,
  agentId: string,
  suggestionId: string,
): Promise<SpecReviewReceipt[]> {
  const rows = await db()
    .select({ review: specReviews })
    .from(suggestions)
    .innerJoin(specReviews, eq(suggestions.id, specReviews.suggestionId))
    .where(and(choice(userId, suggestionId), eq(suggestions.agentId, agentId)))
    .orderBy(desc(specReviews.postedAt))
    .catch(beforeMigration);
  return rows.map(({ review }) =>
    receiptOf(readReceipt({ userId, agentId, suggestionId }, review)),
  );
}

/** For the owner's notification retry after a reload. No draft body or worker address needed. */
export async function findPendingSpecReview(
  userId: string,
  suggestionId: string,
): Promise<Published | undefined> {
  const [row] = await db()
    .select({ agentId: suggestions.agentId, review: specReviews })
    .from(suggestions)
    .innerJoin(specReviews, eq(suggestions.id, specReviews.suggestionId))
    .where(and(choice(userId, suggestionId), isNull(specReviews.notifiedAt)))
    .orderBy(desc(specReviews.postedAt))
    .limit(1)
    .catch(beforeMigration);
  return (
    row &&
    readReceipt({ userId, agentId: row.agentId, suggestionId }, row.review)
  );
}

/** Serialize duplicate submits. The GitHub operation also reconciles its marker
 * if the network or the transaction dies after GitHub has accepted the review.
 * Commit the receipt before attempting notification, in a separate transaction. */
export async function publishSpecReview(
  batch: SpecReviewBatch,
  post: (pull: SpecPull) => Promise<SpecReviewReceipt>,
  notify: (pull: SpecPull, receipt: SpecReviewReceipt) => Promise<boolean>,
): Promise<SpecReviewReceipt & { notified: boolean }> {
  const { userId, suggestionId, requestId, version, headSha, batchId, digest } =
    batch;
  if (!batchId || !digest || !version.split(" ").includes(suggestionId))
    throw stale();
  const batchKey = digestOf("spec review", userId, batchId);
  const { pull, receipt } = await db().transaction(async (transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${batchKey},0))`,
    );
    const [current] = await transaction
      .select({ status: suggestions.status })
      .from(suggestions)
      .where(choice(userId, suggestionId))
      .for("no key update");
    const pull = await findSpecPull(userId, suggestionId, transaction);
    if (
      current?.status !== "waiting" ||
      !pull ||
      pull.headSha !== headSha ||
      pull.requestId !== requestId
    )
      throw stale();
    const [existing] = await transaction
      .select()
      .from(specReviews)
      .where(eq(specReviews.batchKey, batchKey));
    if (existing) {
      if (existing.suggestionId !== suggestionId) throw stale();
      const prior = readReceipt(pull, existing);
      // A choice can move to a fresh decision when another alternative
      // wins. The current request was checked above. Reuse only this exact
      // choice, revision and batch, never the other decision's authority.
      if (
        prior.userId !== userId ||
        prior.suggestionId !== suggestionId ||
        prior.batchId !== batchId ||
        prior.digest !== digest ||
        prior.headSha !== headSha
      )
        throw stale();
      return { pull, receipt: receiptOf(prior) };
    }
    const receipt = receiptOf(await post(pull));
    const saved: Published = {
      userId,
      suggestionId,
      requestId,
      version,
      headSha,
      batchId,
      digest,
      ...receipt,
    };
    await transaction.insert(specReviews).values({
      batchKey,
      suggestionId,
      encryptedReceipt: sealValues(reviewLabel(pull, batchKey), {
        receipt: JSON.stringify(saved),
      }),
    });
    return { pull, receipt };
  });
  const notified = await db().transaction(async (transaction) => {
    const [saved] = await transaction
      .select()
      .from(specReviews)
      .where(eq(specReviews.batchKey, batchKey))
      .for("update");
    if (!saved) throw stale();
    if (saved.notifiedAt) return true;
    if (!(await notify(pull, receipt).catch(() => false))) return false;
    await transaction
      .update(specReviews)
      .set({ notifiedAt: new Date() })
      .where(eq(specReviews.batchKey, batchKey));
    return true;
  });
  return { ...receipt, notified };
}
