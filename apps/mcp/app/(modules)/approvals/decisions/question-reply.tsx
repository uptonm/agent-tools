"use client";

import { Icon } from "@agent-tools/design-kit";
import { useState } from "react";
import { LONGEST_SENTENCE } from "../../../../decisions/kind";
import { TextAreaField } from "../../../../design/field";
import { SubmitButton } from "../../../../design/submit-button";
import { markUp } from "../../../../texts/hidden";
import { sayNo } from "./actions";
import styles from "./one.module.css";

export function QuestionReply({
  id,
  seen,
  options,
}: {
  id: string;
  seen: string;
  options: readonly string[];
}) {
  const [picked, setPicked] = useState<number | "own" | undefined>(
    options.length ? undefined : "own",
  );
  const [draft, setDraft] = useState("");
  const suggested = typeof picked === "number" ? options[picked] : undefined;
  return (
    <form className={styles.reply} action={sayNo}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="seen" value={seen} />
      {suggested && <input type="hidden" name="why" value={suggested} />}
      <p className="ls-help">
        The worker gets your answer with the original question and task.
      </p>
      {options.length > 0 && (
        <fieldset className={styles.replies} aria-label="Choose a reply">
          {options.map((option, index) => (
            <label key={option}>
              <input
                type="radio"
                className="ls-radio"
                name="reply"
                checked={picked === index}
                onChange={() => setPicked(index)}
              />
              <span className="own-words" dir="auto">
                “{markUp(option)}”
              </span>
            </label>
          ))}
          <label>
            <input
              type="radio"
              className="ls-radio"
              name="reply"
              checked={picked === "own"}
              onChange={() => setPicked("own")}
            />
            <span>Write another answer</span>
          </label>
        </fieldset>
      )}
      {picked === "own" && (
        <TextAreaField
          label="Your answer"
          name="why"
          rows={3}
          required
          maxLength={LONGEST_SENTENCE}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      )}
      <div className={styles.replyFooter}>
        <p className="ls-help">
          <Icon name="arrow-right" size={14} /> The next waiting request opens
          after you send.
        </p>
        <SubmitButton
          size="md"
          variant="primary"
          working="Sending…"
          disabled={!suggested && (picked !== "own" || !draft.trim())}
        >
          Send answer
        </SubmitButton>
      </div>
    </form>
  );
}
