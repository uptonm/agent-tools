"use client";

import { CodeInput, InlineValidation } from "@agent-tools/design-kit";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { LonePage } from "../../design/lone-page";
import { SubmitButton } from "../../design/submit-button";
import { AccountInUse } from "../../frame/account-actions";
import { LETTERS } from "../../server/machine-code";
import { findRequest } from "./actions";
import { AnswerButton } from "./answer-button";
import styles from "./code-step.module.css";
import { type Next, NextField } from "./next-step";
import { PROBLEMS, type Tried } from "./problems";

const GROUPS = [4, 4];
const NOTE = "about-the-code";

interface Props {
  /** The code in the link that the owner opened. */
  linked?: string;
  /** What's wrong before they did anything here. */
  problem?: Tried["problem"];
  next: Next;
}

/** First the code that a machine shows: typed, or compared with the one in a link. */
export function CodeStep({ linked, problem, next }: Props) {
  const [tried, find] = useActionState(findRequest, { problem });
  // Somebody else may have sent the link, so its code is only shown.
  if (linked && !tried.problem) {
    return (
      <LonePage
        title="Does this match your machine?"
        description="Continue only if your machine shows this exact code."
        show={
          <CodeInput
            label="Code from the link"
            groups={GROUPS}
            chars={LETTERS}
            value={linked}
            readOnly
          />
        }
        foot={<AccountInUse />}
      >
        <form action={find} className="btns">
          <input type="hidden" name="code" value={linked} />
          <NextField next={next} />
          <AnswerButton name="matches" value="no" variant="raised">
            No match
          </AnswerButton>
          <AnswerButton name="matches" value="yes" variant="primary">
            It matches
          </AnswerButton>
        </form>
      </LonePage>
    );
  }
  return (
    <LonePage
      title="Connect a machine"
      description="Enter the code shown in your terminal."
      foot={<AccountInUse />}
    >
      <form action={find} noValidate>
        <CodeFields tried={tried} />
        <NextField next={next} />
        <SubmitButton size="touch" variant="primary" block>
          Continue
        </SubmitButton>
      </form>
    </LonePage>
  );
}

/** What's wrong is there until the code changes. */
function CodeFields({ tried }: { tried: Tried }) {
  const { pending } = useFormStatus();
  const [changed, setChanged] = useState<Tried>();
  const problem = changed === tried ? undefined : tried.problem;
  return (
    <>
      <div className={styles.code}>
        <CodeInput
          name="code"
          label="The code that your machine shows"
          groups={GROUPS}
          chars={LETTERS}
          defaultValue={tried.code}
          onChange={() => setChanged(tried)}
          busy={pending}
          invalid={Boolean(problem) && !pending}
          autoFocus
          aria-describedby={NOTE}
        />
      </div>
      <div className={`note ${styles.note}`} id={NOTE}>
        {problem ? (
          <InlineValidation>{PROBLEMS[problem]}</InlineValidation>
        ) : (
          <span>Letters only. Capitals and dashes don't matter.</span>
        )}
      </div>
    </>
  );
}
