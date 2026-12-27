import type { LookedUp } from "../../../../decisions/look";
import { open } from "../../../../repo-texts/read";
import { specsOf } from "../../../../repo-texts/specs";
import { differenceOf } from "../../../../suggestions/change";
import type { SuggestionDetails } from "../../../../suggestions/suggestions";
import { isTooLong } from "../../../../texts/paragraphs";
import { Untrusted } from "../../../untrusted";
import { AffectedSections } from "../../specs/[...place]/review";
import { specOf } from "../../specs/decision-queue";
import type { FeedbackTarget } from "../../specs/feedback";
import { FileComparison } from "../../specs/file-comparison";
import request from "../request.module.css";
import styles from "./suggested.module.css";

/** What goes and what comes. With several, each has a card of its own, and only the file is the same for all. */
export function Suggested({
  details: { theirName, before, suggestions },
  choice,
  target,
}: {
  target?: FeedbackTarget | undefined;
  details: SuggestionDetails;
  choice?: string;
}) {
  const isOnly = choice === undefined && suggestions.length === 1;
  const one = isOnly
    ? suggestions[0]
    : suggestions.find(({ id }) => id === choice);
  return (
    <>
      {theirName !== undefined && choice === undefined && (
        <div className={styles.label}>
          Its file
          <div className={`${request.text} ${styles.file}`}>
            <Untrusted text={theirName} />
          </div>
        </div>
      )}
      {one && (
        <div className={isOnly ? undefined : styles.changes}>
          <p className={styles.legend}>
            <span>− Repository before</span> <span>+ Agent proposal</span>
          </p>
          <FileComparison
            difference={differenceOf(before, one.after)}
            target={target && { ...target, choice: one.id }}
          />
        </div>
      )}
    </>
  );
}

// Only for the owner's live review. Never include the accepted copy in an
// agent response or replace the exact repository diff bound to the decision.
export async function AcceptedComparison({
  userId,
  decision,
  target,
}: {
  target?: FeedbackTarget | undefined;
  userId: string;
  decision: LookedUp;
}) {
  const place = specOf(decision);
  const details = decision.shown?.details as SuggestionDetails | undefined;
  if (!place || !details) return null;
  const file = await open(specsOf(userId), "owner", place);
  if (!file || file.approvedBlob === null)
    return (
      <p className="ls-help">
        {!file && details.before
          ? "Accepted version unavailable."
          : "No accepted version yet."}{" "}
        Review the proposed text below.
      </p>
    );
  const accepted = file.mark ? file.approved : file.text;
  if (accepted === undefined || isTooLong(accepted))
    return (
      <p className="ls-help">
        Accepted version unavailable. The diff below uses the repository copy.
      </p>
    );
  if (accepted === details.before)
    return (
      <div className={styles.baseline}>
        The repository copy matches your accepted version.
        {details.suggestions.length === 1 && details.suggestions[0] && (
          <AffectedSections
            difference={differenceOf(accepted, details.suggestions[0].after)}
          />
        )}
      </div>
    );
  return (
    <section
      className={styles.baseline}
      aria-label="Compared with your accepted spec"
    >
      <strong>The repository has other changes you haven’t accepted.</strong>
      <p>
        Compare the full result with your accepted spec here. The separate diff
        below shows just what the agent would change.
      </p>
      {details.suggestions.map(({ id, after }, index) => {
        const difference = differenceOf(accepted, after);
        return (
          <details key={id} open={details.suggestions.length === 1}>
            <summary>
              Accepted spec to proposed result
              {details.suggestions.length > 1 && ` · Option ${index + 1}`}
            </summary>
            <AffectedSections difference={difference} />
            <p className={styles.legend}>
              <span>− Accepted</span> <span>+ Repository with proposal</span>
            </p>
            <FileComparison
              difference={difference}
              target={target && { ...target, choice: id, baseline: "accepted" }}
            />
          </details>
        );
      })}
    </section>
  );
}
