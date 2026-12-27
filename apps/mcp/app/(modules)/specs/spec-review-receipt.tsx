import type { SpecReview } from "../../../repo-texts/review";
import {
  diffOf,
  ReviewContext,
  ReviewDiff,
  ReviewSource,
} from "./[...place]/review";

export function SpecReviewReceipt({ details }: { details: SpecReview }) {
  return (
    <>
      <ReviewSource details={details} />
      <ReviewContext details={details} />
      <p>
        <strong>Recommendation</strong> {details.recommendation}
      </p>
      <ReviewDiff details={details} diff={diffOf(details)} />
    </>
  );
}
