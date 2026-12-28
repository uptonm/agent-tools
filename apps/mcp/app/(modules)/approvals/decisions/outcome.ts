import type { InlineAlertProps } from "@agent-tools/design-kit";
import type { Shown } from "../../../../decisions/kind";
import type { Decision } from "../../../../decisions/look";
import { RUN_ASKS, START_PLAN } from "../../../../queue/runs";
import { lengthOf } from "../../../../server/time";
import { viewOf, wordsOf } from "./views";

/** What the owner said, at the start of a sentence: "You approved". */
export function saidOf({ kind, saved }: Pick<Decision, "kind" | "saved">) {
  const { saidYes, saidNo } = wordsOf(kind);
  if (saved?.answer === "late") return "Nobody answered";
  if (saved?.answer === "drop") return "You dropped this";
  return saved?.answer === "no" ? saidNo : saidYes;
}

export function recordedAnswer({ kind, saved, context }: Decision) {
  if (kind !== RUN_ASKS && kind !== START_PLAN && kind !== "message-question") {
    return undefined;
  }
  if (saved?.answer === "no") {
    return (
      saved.words ??
      (viewOf(kind).question ? "No written reply" : wordsOf(kind).no)
    );
  }
  if (saved?.answer === "yes") return wordsOf(kind).yes;
  if (saved?.answer === "choice") {
    const choice = (context as Shown | undefined)?.choices?.find(
      ({ value }) => value === saved.words,
    );
    return choice?.words ?? choice?.label ?? wordsOf(kind).choose;
  }
}

interface Outcome {
  text: string;
  tone: InlineAlertProps["tone"];
  /** The same in the list, before how long ago. */
  short: string;
}

/** What became of one that's over. */
export function outcomeOf(decision: Decision): Outcome {
  const said = saidOf(decision);
  const { status, saved, ending } = decision;
  switch (status) {
    case "withdrawn":
      if (ending?.withdrawal?.supersededBy)
        return {
          short: "Superseded",
          text: "Superseded. The plan didn’t start.",
          tone: "neutral",
        };
      return {
        short: "Withdrawn",
        text: "Withdrawn. The plan didn’t start.",
        tone: "neutral",
      };
    case "recorded":
      return {
        text: "No decision needed.",
        tone: "neutral",
        short: "No decision needed",
      };
    case "done": {
      if (viewOf(decision.kind).question) {
        return { text: "Answer sent.", tone: "success", short: "Answer sent" };
      }
      // Nothing came of a no, nor of an answer that only tells the agent something.
      const isPlain =
        saved?.answer === "no" || Boolean(viewOf(decision.kind).onlyTells);
      const plain = isPlain ? `${said}.` : `${said}, and it's done.`;
      return {
        // It says what's true instead: a pull request isn't the end of it.
        text: ending ? `${said}. ${ending.line}.` : plain,
        tone: isPlain ? "neutral" : "success",
        short: said,
      };
    }
    case "dropped":
      return {
        text: "You dropped this. Your answer isn't tried again, and what a try has already done stays.",
        tone: "neutral",
        short: "You dropped it",
      };
    case "late":
      return {
        text: "Agent Tools expired this request because its deadline passed before anyone answered.",
        tone: "neutral",
        short: "Expired",
      };
    default:
      return {
        text: "There's nothing left to decide. It was taken back, or what it's about has changed.",
        tone: "neutral",
        short: "Nothing left to decide",
      };
  }
}

/** When an answer is tried again. The clock looks every 15 minutes, so nobody knows the minute. */
export function nextTryOf({ nextTryAt }: Pick<Decision, "nextTryAt">): string {
  const left = (nextTryAt?.getTime() ?? 0) - Date.now();
  return left < 60_000
    ? "It's tried again in a few minutes."
    : `It's tried again in about ${lengthOf(left)}.`;
}

/**
 * Why the owner's press saved nothing. It's in the page's address, and anybody
 * can send them a link with that. So it's true too when they pressed nothing,
 * and never tells them to press.
 */
export const NOT_SAVED = {
  changed:
    "If you just answered, nothing was saved, because it has changed since you saw it. Look at it again.",
  refused:
    "If you just answered, that didn't work, and nothing was saved. It still waits for you.",
};
export type NotSaved = keyof typeof NOT_SAVED;

export const notSavedIn = (value: unknown): NotSaved | undefined =>
  Object.keys(NOT_SAVED).find((why): why is NotSaved => why === value);
