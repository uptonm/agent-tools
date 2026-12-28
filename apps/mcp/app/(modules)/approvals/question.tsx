import type { QuestionChoice } from "@agent-tools/internal";
import { useId } from "react";
import type { DelegatedAnswer } from "../../../db/approval-answers";
import type { SavedRequest } from "../../../db/approvals";
import { OneOf } from "../../../design/one-of";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { agoAfter } from "../../../server/time";
import { AgentPortrait } from "../../agent-place";
import {
  ButtonWords,
  Name,
  Untrusted,
  UntrustedMarkdown,
} from "../../untrusted";
import { answerRequest } from "./actions";
import { Deny } from "./deny";
import styles from "./request.module.css";

type Question = NonNullable<SavedRequest["question"]>;

/** What the service itself wants to know from the owner, before it does what the agent asked for. */
export const QuestionCard = ({
  question: { from, message, isApproved, approvedByActivityId },
  askedAt,
  approver,
}: {
  question: Question;
  /** What the service says is from then, and may have changed since. */
  askedAt: Date;
  approver?: DelegatedAnswer | undefined;
}) => (
  <TitledCard title={`${from} asks you too`}>
    <p>
      {isApproved ? (
        <>
          {approver !== undefined ? (
            <>
              <AgentPortrait
                name={approver.agentName}
                picture={approver.agentPicture}
                origin={approver.agentPlace}
              />
              <Name text={approver.agentName} /> approved this for you.
            </>
          ) : approvedByActivityId ? (
            "This was approved for you."
          ) : (
            "You approved this."
          )}{" "}
          {from} wants your answer as well before it does it.
        </>
      ) : (
        `This is on Allow for this agent, but ${from} wants your answer first.`
      )}{" "}
      It asked {agoAfter(askedAt)}. Nothing was changed yet.
    </p>
    {message && (
      <div className={`${styles.text} ${styles.message}`}>
        <UntrustedMarkdown text={message} />
      </div>
    )}
  </TitledCard>
);

/** A button for each of the service's own answers, in its order and its words. */
export function Choices({
  id,
  seen,
  question: { title, choices, aboutLasting },
}: {
  id: string;
  /** Undefined when nothing can be approved now. A no always can. */
  seen: string | undefined;
  question: Question;
}) {
  const titleId = useId();
  const once = choices.filter(({ isNo, isLasting }) => !isNo && !isLasting);
  const isMain = (each: QuestionChoice) =>
    once.length === 1 && each === once[0];
  return (
    <fieldset
      className={styles.answer}
      {...(title ? { "aria-labelledby": titleId } : { "aria-label": "Answer" })}
    >
      {title && (
        <div id={titleId}>
          <Untrusted text={title} />
        </div>
      )}
      <div className={`${styles.buttons} ${styles.choices}`}>
        <OneOf>
          {choices
            .filter(({ isNo }) => isNo || seen)
            .map((each) => (
              <form key={each.value} action={answerRequest}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="seen" value={seen} />
                <input type="hidden" name="choice" value={each.value} />
                <SubmitButton
                  size="lg"
                  {...(isMain(each) && { variant: "primary" })}
                  working={each.isNo ? "Denying…" : "Running…"}
                >
                  <ButtonWords text={each.label} />
                </SubmitButton>
              </form>
            ))}
          {!choices.some(({ isNo }) => isNo) && <Deny id={id} />}
        </OneOf>
      </div>
      {seen && aboutLasting && <p className="ls-help">{aboutLasting}</p>}
    </fieldset>
  );
}
