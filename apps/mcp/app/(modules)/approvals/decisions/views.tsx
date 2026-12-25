import type { ReactNode } from "react";
import type { SuggestionDetails } from "../../../../suggestions/suggestions";
import { FAILED_TWICE, type FailedTwice } from "../../../../work/failed-twice";
import { FailedTwiceDetails } from "./failed-twice";
import { Suggested } from "./suggested";

/** What a kind says instead of Approve and Deny. */
export interface Words {
  /** Over the agent's words: "Why it asks". */
  readonly heading: string;
  readonly yes: string;
  readonly no: string;
  /** For the chosen one of several, and for none of so many. */
  readonly choose: string;
  readonly none: (many: number) => string;
  /** In the list, and at the start of a sentence: "You approved". */
  readonly saidYes: string;
  readonly saidNo: string;
  /** After a press on No, over the field for the owner's own sentence. */
  readonly why: { readonly title: string; readonly about: string };
}

export const WORDS: Words = {
  heading: "Why it asks",
  yes: "Approve",
  no: "Deny",
  choose: "Approve this one",
  none: (many) => (many === 2 ? "Deny both" : "Deny all"),
  saidYes: "You approved",
  saidNo: "You denied",
  why: {
    title: "Deny it?",
    about: "You can say why. The agent reads it.",
  },
};

/** What one kind of decision looks like on Approvals. What it does is in `decision-kinds.ts`. */
export interface DecisionView<Details = unknown> {
  /** The heading over all of them in the list: "Suggestions". */
  readonly group: string;
  /** One of them: "Suggestion". */
  readonly name: string;
  /** One of the kit's, such as "file". */
  readonly icon: string;
  readonly words?: Partial<Words>;
  /**
   * What an agent wrote that isn't in a box, in `Details` or in the title: "the
   * new text after the plus". The page says whose it is, so it needs a mark or
   * a place that this can name.
   */
  readonly theirs?: string;
  /**
   * For a kind whose answers only tell the agent something. It says so in Agent
   * Tools' own words, right over the buttons: "It approves nothing." Then no
   * button is blue, because blue means that something happens, and each of
   * `Shown.choices` is a button of its own, with the agent's words on it in
   * quotes.
   */
  readonly onlyTells?: string;
  /**
   * What only this kind has, between who asks and the buttons. With a `choice`,
   * it's for the card of that one. It shows nothing that isn't in `details`,
   * because the owner's answer only counts for what `show` returned. With
   * `stillCounts`, it even counts for the version alone, so that has to change
   * with everything that stands here. It decides nothing either.
   */
  Details?(props: {
    readonly details: Details;
    readonly choice?: string;
  }): ReactNode;
}

/** Keeps the type of its details, which is the one that its `show` returns. */
export const view = <Details,>(own: DecisionView<Details>): DecisionView =>
  own as DecisionView;

/** One for each of `decision-kinds.ts`, by the same name. A test compares them. */
export const decisionViews: Readonly<Record<string, DecisionView>> = {
  specs: view<SuggestionDetails>({
    group: "Suggestions",
    name: "Suggestion",
    icon: "file",
    theirs: "the new text after each plus",
    Details: Suggested,
  }),
  "message-question": {
    group: "Questions",
    name: "Question",
    icon: "message",
    words: {
      heading: "What it asks",
      none: () => "Something else",
      saidYes: "You answered",
      saidNo: "You picked none of its answers",
      why: {
        title: "Something else?",
        about: "You can write what. The agent reads it.",
      },
    },
    onlyTells:
      "The agent wrote the answers in quotes. What you pick only goes to this agent. It approves nothing, whatever a button says.",
  },
  "message-task": {
    group: "Tasks",
    name: "Task",
    icon: "check",
    words: {
      heading: "What it asks",
      yes: "Done",
      saidYes: "You marked it as done",
    },
    onlyTells:
      "Done only tells this agent that you pressed it. It approves nothing.",
  },
  [FAILED_TWICE]: view<FailedTwice>({
    group: "Failed twice",
    name: "Task that failed twice",
    icon: "checklist",
    words: {
      yes: "Try again",
      no: "Drop it",
      saidYes: "You said to try again",
      saidNo: "You dropped the task",
      why: {
        title: "Drop the task?",
        about:
          "It's canceled in Linear, where you can bring it back. You can note why.",
      },
    },
    theirs: "the name in the line of each try, and the project's name",
    Details: FailedTwiceDetails,
  }),
};

/** For a kind without one, which a test doesn't let in. */
const PLAIN: DecisionView = {
  group: "Others",
  name: "Decision",
  icon: "inbox",
};

export const viewOf = (kind: string): DecisionView =>
  (Object.hasOwn(decisionViews, kind) && decisionViews[kind]) || PLAIN;

export const wordsOf = (kind: string): Words => ({
  ...WORDS,
  ...viewOf(kind).words,
});
