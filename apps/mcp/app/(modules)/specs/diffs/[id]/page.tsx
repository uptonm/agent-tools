import { Button, InlineAlert, TextLink } from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { requireOwner } from "../../../../../auth/clerk";
import { SPECS } from "../../../../../db/repo-texts";
import { findPendingSpecReview } from "../../../../../db/spec-pulls";
import { findDecision, findKind } from "../../../../../decisions/look";
import { Page, Stack } from "../../../../../design/page";
import { PageHeader } from "../../../../../design/page-header";
import { list, open } from "../../../../../repo-texts/read";
import { reviewSnapshot } from "../../../../../repo-texts/review";
import { specsOf } from "../../../../../repo-texts/specs";
import type { SuggestionDetails } from "../../../../../suggestions/suggestions";
import { FromAgent } from "../../../../agent-place";
import { Untrusted } from "../../../../untrusted";
import {
  AcceptedComparison,
  Suggested,
} from "../../../approvals/decisions/suggested";
import { livePage } from "../../../live-page";
import { Review, SameText } from "../../[...place]/review";
import { linkedChoices, specOf } from "../../linked-review";
import { LookAgain } from "../../look-again";
import { type LinkedReview, ReviewSession } from "../../proposal-controls";
import { reviewQueue } from "../../review-queue";
import { acceptedPath, decodeSpec } from "../../spec-links";

export const metadata = { title: "Spec change" };
const parents = [{ label: "Specs", href: "/specs", icon: "file" }];
async function DiffPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requireOwner();
  const { id } = await params;
  const shelf = specsOf(userId);
  const ref = /^([0-9a-f]{64})-([a-zA-Z0-9_-]+)$/.exec(id);
  if (ref) {
    const place = decodeSpec(ref[2] ?? "");
    if (!place) notFound();
    const spec = await open(shelf, "owner", place);
    if (!spec) notFound();
    const snapshot = reviewSnapshot(spec);
    if (!snapshot?.details || ref[1] !== snapshot.version)
      return (
        <>
          <PageHeader title="Spec change" parents={parents} />
          <Page>
            <InlineAlert
              tone="neutral"
              title="This review is no longer current"
            >
              This version is no longer available for review.{" "}
              <TextLink href="/specs">See current specs and changes</TextLink>
            </InlineAlert>
          </Page>
        </>
      );
    const all = await list(shelf, "owner");
    return (
      <Review
        spec={spec}
        name={spec.approvedHeading ?? spec.path}
        details={snapshot.details}
        version={snapshot.version}
        queue={await reviewQueue(userId, all)}
      >
        <SameText spec={spec} all={all} />
        <Suspense>
          <LookAgain userId={userId} />
        </Suspense>
      </Review>
    );
  }
  if (
    !z.uuid().safeParse(id).success ||
    (await findKind(userId, id)) !== SPECS.kind
  )
    notFound();
  const decision = await findDecision(userId, id, { onlyLooks: true });
  if (!decision) notFound();
  const place = specOf(decision);
  const file = place ? await open(shelf, "owner", place) : undefined;
  const shown =
    !decision.isUnreadable && decision.status === "waiting"
      ? decision.shown
      : undefined;
  const details = shown?.details as SuggestionDetails | undefined;
  const target =
    shown && place
      ? {
          place,
          version: shown.version,
          proposalId: id,
          baseline: "repository" as const,
        }
      : undefined;
  const reviews = new Map<string, LinkedReview>();
  if (!decision.isUnreadable) {
    const choices = await linkedChoices(userId, decision);
    await Promise.all(
      choices.map(async (review) => {
        const pending = await findPendingSpecReview(userId, review.choice);
        reviews.set(review.choice, {
          ...review,
          ...(pending && {
            pending: { reviewId: pending.reviewId, url: pending.url },
          }),
        });
      }),
    );
  }
  return (
    <>
      <PageHeader title="Agent proposal" parents={parents} />
      <Page>
        <Suspense>
          <LookAgain userId={userId} />
        </Suspense>
        <ReviewSession>
          <Stack>
            <h1 className="ls-h1">{shown?.title ?? "Spec proposal"}</h1>
            {file?.approvedBlob && (
              <TextLink href={acceptedPath(file.place)}>
                Read accepted spec
              </TextLink>
            )}
            {shown && details && !decision.isUnreadable ? (
              <>
                <AcceptedComparison
                  decision={decision}
                  userId={userId}
                  target={target}
                />
                {details.suggestions.map(({ id: choice }, index) => {
                  const option = shown.choices?.find(
                    (each) => each.value === choice,
                  );
                  const from = option?.from ?? shown.from;
                  const why = option?.words ?? shown.words;
                  return (
                    <section key={choice}>
                      <h2 className="ls-h2">
                        {option ? `Proposal ${index + 1}` : "Agent changes"}
                      </h2>
                      {from && <FromAgent {...from} />}
                      {why && <Untrusted text={why} />}
                      <Suggested
                        target={
                          target && { ...target, review: reviews.get(choice) }
                        }
                        details={details}
                        {...(option ? { choice } : {})}
                      />
                    </section>
                  );
                })}
              </>
            ) : (
              <InlineAlert tone="neutral">
                The live proposal is no longer available. Open the decision for
                its current state.
              </InlineAlert>
            )}
            {(!details || reviews.size !== details.suggestions.length) && (
              <Button href={`/approvals/${id}`} iconEnd="chevron-right">
                Open decision
              </Button>
            )}
          </Stack>
        </ReviewSession>
      </Page>
    </>
  );
}

export default livePage("specs", DiffPage, "GitHub");
