import { createHash } from "node:crypto";
import { z } from "zod";
import { findAgent } from "../../../db/agents";
import { findRun } from "../../../db/queue";
import { SPECS } from "../../../db/repo-texts";
import {
  findPendingSpecReview,
  findSpecPull,
  publishSpecReview,
  type SpecPull,
  type SpecReviewReceipt,
} from "../../../db/spec-pulls";
import { findDecision, findKind } from "../../../decisions/look";
import { isHeld, steerWorker } from "../../../queue/runs";
import { placeOf } from "../../../repo-texts/place";
import { postProposalReview } from "../../../repo-texts/proposal-github";
import { specsOf } from "../../../repo-texts/specs";
import { differenceOf } from "../../../suggestions/change";
import type { SuggestionDetails } from "../../../suggestions/suggestions";
import { canShowLines } from "./line-safety";
import { specOf } from "./linked-review";

const comment = z
  .strictObject({
    side: z.enum(["LEFT", "RIGHT"]),
    start: z.int().positive(),
    end: z.int().positive(),
    body: z.string().trim().min(1).max(65536),
  })
  .refine(({ start, end }) => end >= start);
const request = z
  .strictObject({
    id: z.uuid(),
    choice: z.uuid(),
    seen: z.string().min(1),
    headSha: z.string().regex(/^[a-f0-9]{40}$/),
    drafts: z.array(comment).min(1).optional(),
    retry: z.int().positive().optional(),
  })
  .refine(({ retry, drafts }) => Boolean(retry) !== Boolean(drafts));

/** The review link is also durable in the author's own proposal outcome. Only
 * steer the bound worker. A waiting question belongs to the queue and a
 * review must never answer it or start a different worker. */
export async function notifyAuthor(
  pull: SpecPull,
  receipt: SpecReviewReceipt,
  delivery = { findRun, findAgent, isHeld, steerWorker },
) {
  const { userId, agentId, runId, workerRun } = pull;
  if (!runId) return true;
  if (
    !workerRun ||
    receipt.url !== `${pull.url}#pullrequestreview-${receipt.reviewId}`
  )
    return false;
  const [run, agent] = await Promise.all([
    delivery.findRun(userId, runId, agentId),
    delivery.findAgent(userId, agentId),
  ]);
  if (
    !agent ||
    agent.isWaiting ||
    agent.isPaused ||
    !run ||
    run.agentId !== agentId ||
    run.workerRun !== workerRun ||
    run.state !== "works" ||
    run.checkpointAskedAt ||
    (await delivery.isHeld(userId, run.plan))
  )
    return false;
  return delivery.steerWorker(
    { ...run, workerRun },
    `The owner requested changes to your spec proposal. Read the review at ${receipt.url} and submit the revisions for review. This is not approval to merge.`,
    `spec-review-${pull.suggestionId}-${receipt.reviewId}`,
  );
}

export const reviewServices = {
  findKind,
  findDecision,
  findSpecPull,
  findPendingSpecReview,
  publishSpecReview,
  postProposalReview,
  notifyAuthor,
};

const stale =
  "The proposal or revision changed. Your drafts are still here. Copy them before reopening the review.";
export type FeedbackResult =
  | { problem: string }
  | {
      url: string;
      reviewId: number;
      notified: boolean;
      worker: boolean;
      pending?: { url: string; reviewId: number };
    };

/** Re-read the exact approval and choice on the server. No PR address,
 * recipient, repository or file name comes from the form. */
export async function requestRevision(
  userId: string,
  raw: unknown,
  services = reviewServices,
): Promise<FeedbackResult> {
  const parsed = request.safeParse(raw);
  if (!parsed.success)
    return {
      problem: "Check the selected lines and enter a comment for each draft.",
    };
  const { id, choice, headSha, seen, drafts, retry } = parsed.data;
  try {
    if ((await services.findKind(userId, id)) !== SPECS.kind)
      return { problem: stale };
    const decision = await services.findDecision(userId, id, {
      onlyLooks: true,
    });
    if (
      !decision ||
      decision.isUnreadable ||
      decision.status !== "waiting" ||
      decision.seen !== seen ||
      !decision.shown
    )
      return { problem: stale };
    const details = decision.shown.details as SuggestionDetails | undefined;
    const one = details?.suggestions.find((item) => item.id === choice);
    if (
      !details ||
      !one ||
      !canShowLines(differenceOf(details.before, one.after))
    )
      return { problem: stale };
    const pull = await services.findSpecPull(userId, choice);
    if (
      pull?.status !== "waiting" ||
      pull.requestId !== decision.about ||
      pull.headSha !== headSha ||
      placeOf(pull) !== specOf(decision)
    )
      return { problem: stale };
    const version = decision.shown.version;
    const pending = retry
      ? await services.findPendingSpecReview(userId, choice)
      : undefined;
    if (retry && (!pending || pending.reviewId !== retry))
      return { problem: "That review is no longer awaiting notification." };
    const digest =
      pending?.digest ??
      createHash("sha256")
        .update(JSON.stringify(drafts ?? []))
        .digest("hex");
    // Repeat submissions and uncertain network responses reconcile the same
    // review, even after a competing choice moves this one to a new decision.
    // Only editing the comments creates a new batch for this revision.
    const batchId =
      pending?.batchId ??
      createHash("sha256")
        .update(JSON.stringify([choice, headSha, digest]))
        .digest("hex");
    const batch = {
      userId,
      requestId: decision.about,
      suggestionId: choice,
      version,
      headSha,
      digest,
      batchId,
    };
    const result = await services.publishSpecReview(
      batch,
      async (current) => {
        if (!drafts || pending)
          throw new Error("A retry must reuse the stored review.");
        const posted = await services.postProposalReview(
          specsOf(userId),
          current,
          drafts,
          batchId,
          one.after,
        );
        return { reviewId: posted.id, url: posted.url };
      },
      services.notifyAuthor,
    );
    // An unavailable worker needn't block other batches. Offer older
    // undelivered links one at a time after a successful retry.
    const next = result.notified
      ? await services.findPendingSpecReview(userId, choice)
      : result;
    return {
      ...result,
      worker: Boolean(pull.runId),
      ...(next && { pending: { reviewId: next.reviewId, url: next.url } }),
    };
  } catch {
    return {
      problem: retry
        ? "The worker could not be notified. Retry without posting again."
        : "Could not confirm the review. Check the pull request and selected lines, then retry. Your drafts are still here.",
    };
  }
}
