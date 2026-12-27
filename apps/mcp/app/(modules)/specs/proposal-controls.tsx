"use client";

import {
  Button,
  Checkbox,
  InlineAlert,
  TextLink,
} from "@agent-tools/design-kit";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useState,
  useTransition,
} from "react";
import { SubmitButton } from "../../../design/submit-button";
import { choose, sayYes } from "../approvals/decisions/actions";
import type { FeedbackDraft } from "./feedback";
import styles from "./line-viewer.module.css";
import { requestChanges } from "./request-changes";
import type { FeedbackResult } from "./review-feedback";

export interface LinkedReview {
  id: string;
  seen: string;
  choice: string;
  multiple: boolean;
  url: string;
  headSha: string;
  pending?: { reviewId: number; url: string };
}

// Approval of one alternative closes the whole decision. Protect drafts in
// the other alternatives and in comparisons against the accepted version.
const ReviewContext = createContext<{
  dirty: boolean;
  mark: (key: string, dirty: boolean) => void;
} | null>(null);
export function ReviewSession({ children }: { children: ReactNode }) {
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const mark = useCallback(
    (key: string, active: boolean) =>
      setDirty((old) => {
        if (old.has(key) === active) return old;
        const next = new Set(old);
        if (active) next.add(key);
        else next.delete(key);
        return next;
      }),
    [],
  );
  return (
    <ReviewContext.Provider value={{ dirty: dirty.size > 0, mark }}>
      {children}
    </ReviewContext.Provider>
  );
}
export function useProtectDrafts(active: boolean) {
  const key = useId();
  const mark = useContext(ReviewContext)?.mark;
  useEffect(() => {
    if (!active || !mark) return;
    mark(key, true);
    return () => mark(key, false);
  }, [key, active, mark]);
}

export function ProposalControls({
  review,
  drafts,
  editing,
  onPosted,
}: {
  review: LinkedReview;
  drafts: FeedbackDraft[];
  editing: boolean;
  onPosted: (sent: FeedbackDraft[]) => void;
}) {
  const [read, setRead] = useState(false);
  const [busy, start] = useTransition();
  const [result, setResult] = useState<FeedbackResult>();
  const [awaiting, setAwaiting] = useState(review.pending);
  const dirty =
    useContext(ReviewContext)?.dirty || editing || drafts.length > 0;
  function submit(retry?: number) {
    if (busy || editing || (!drafts.length && !retry)) return;
    start(async () => {
      try {
        const { id, choice, seen, headSha } = review;
        const receipt = await requestChanges({
          id,
          choice,
          seen,
          headSha,
          ...(retry
            ? { retry }
            : {
                drafts: drafts.map(({ body, start, end, side }) => ({
                  body,
                  start,
                  end,
                  side,
                })),
              }),
        });
        setResult(receipt);
        if ("problem" in receipt) return;
        if (!retry) onPosted(drafts);
        setAwaiting(receipt.pending);
      } catch {
        setResult({
          problem:
            "The response was interrupted. Retry to check for an existing review.",
        });
      }
    });
  }
  return (
    <section aria-label="Review decision" className={styles.reviewActions}>
      <p>
        Approve marks the draft ready for review. Merge separately on GitHub.
        Request changes posts your comments on this pull request and leaves
        approval pending.
      </p>
      {result && "problem" in result && (
        <InlineAlert tone="warning">{result.problem}</InlineAlert>
      )}
      {awaiting && (
        <div role="status">
          <TextLink href={awaiting.url} external>
            Feedback posted
          </TextLink>{" "}
          · Worker notification pending. The review is available to the agent on
          its proposal.{" "}
          <Button
            type="button"
            variant="secondary"
            disabled={busy || editing}
            onClick={() => submit(awaiting.reviewId)}
          >
            Retry notification
          </Button>
        </div>
      )}
      {result && "url" in result && result.notified && (
        <p role="status">
          <TextLink href={result.url} external>
            Changes requested
          </TextLink>{" "}
          ·{" "}
          {result.worker
            ? "Worker notified."
            : "The agent can retrieve this review from its proposal."}
        </p>
      )}
      {dirty && (
        <p>
          {editing
            ? "Finish your inline comment before sending."
            : "Send or remove outstanding drafts before approving."}
        </p>
      )}
      <form action={review.multiple ? choose : sayYes}>
        <input type="hidden" name="id" value={review.id} />
        <input type="hidden" name="choice" value={review.choice} />
        <input type="hidden" name="seen" value={review.seen} />
        <input type="hidden" name="read" value={read ? "yes" : ""} />
        <Checkbox label="I read the diff" checked={read} onChange={setRead} />
        <div>
          <Button
            type="button"
            variant="secondary"
            disabled={busy || editing || !drafts.length}
            onClick={() => submit()}
          >
            {busy ? "Sending…" : "Request changes"}
          </Button>
          <SubmitButton
            variant="primary"
            disabled={!read || Boolean(dirty) || busy}
            working="Approving…"
          >
            Approve
          </SubmitButton>
        </div>
      </form>
    </section>
  );
}
