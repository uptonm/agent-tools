import type { ReactNode } from "react";
import type {
  PausedPlan,
  PlanToStart,
  RunWords,
  ToMerge,
} from "../../../../queue/kinds";
import {
  FAILED_TWICE,
  MERGE_YOURSELF,
  PLAN_PAUSED,
  READ_TWICE,
  RUN_ASKS,
  START_PLAN,
  TASK_PAUSED,
  WORKER_UPDATE,
} from "../../../../queue/runs";
import { SPEC_ACCEPTED, type SpecReview } from "../../../../repo-texts/review";
import type { SuggestionDetails } from "../../../../suggestions/suggestions";
import { SpecReviewReceipt } from "../../specs/spec-review-receipt";
import {
  MergeDetails,
  PausedDetails,
  PlanDetails,
  PlanLine,
  ReadDetails,
  RunDetails,
  RunQuestion,
  RunQuestionLine,
} from "./queue";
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
  /** The choice panel sends a reply to whoever asked. */
  readonly question?: boolean;
  /** For a message to the owner: they can tap an address in `Shown.words`, and see all of it before it opens. */
  readonly canTap?: boolean;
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
  /**
   * Its line in the list while it isn't over, in place of `Shown.line`: for a
   * kind whose rows would otherwise all read the same. From `details` alone,
   * as `Details` is.
   */
  Line?(props: { readonly details: Details }): ReactNode;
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
  [SPEC_ACCEPTED]: view<SpecReview>({
    group: "Specs",
    name: "Spec change",
    icon: "file",
    words: { saidYes: "You accepted the change" },
    Details: SpecReviewReceipt,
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
    canTap: true,
  },
  "message-task": {
    group: "Tasks",
    name: "Task",
    icon: "check",
    words: {
      heading: "What it asks",
      yes: "Done",
      no: "Not doing it",
      saidYes: "You marked it as done",
      saidNo: "You said that you won't do it",
      why: {
        title: "Not doing it?",
        about: "You can say why. The agent reads it.",
      },
    },
    onlyTells:
      "Both buttons only tell this agent what you pressed. They approve nothing.",
    canTap: true,
  },
  "message-update": {
    group: "Message updates",
    name: "Message",
    icon: "message",
    words: { heading: "Status update" },
    canTap: true,
  },
  [TASK_PAUSED]: {
    group: "Paused tasks",
    name: "Paused task",
    icon: "checklist",
    words: {
      heading: "Task and reason for the pause",
      yes: "Release task",
      saidYes: "You released the task",
    },
  },
  [START_PLAN]: view<PlanToStart>({
    group: "Plans",
    name: "Plan",
    icon: "checklist",
    words: {
      yes: "Approve and queue",
      no: "Decline plan",
      saidYes: "You approved the plan",
      saidNo: "You declined the plan",
      why: {
        title: "Not yet?",
        about:
          "These tasks wait until somebody asks again. Tasks of this plan that have your yes already go on.",
      },
    },
    theirs: "the project's name",
    Details: PlanDetails,
    Line: PlanLine,
  }),
  [RUN_ASKS]: view<RunWords>({
    group: "Workers that wait for you",
    name: "Question",
    icon: "message",
    question: true,
    words: {
      no: "Answer",
      saidNo: "You answered",
      why: {
        title: "Your answer",
        about:
          "This worker gets it and goes on. The reader of its pull request gets it too, and so does the next worker if the task is tried again.",
      },
    },
    Details: RunQuestion,
    Line: RunQuestionLine,
  }),
  [WORKER_UPDATE]: view<RunWords>({
    group: "Worker updates",
    name: "Worker update",
    icon: "message",
    Details: RunDetails,
  }),
  [FAILED_TWICE]: view<RunWords>({
    group: "Failed twice",
    name: "Task that failed twice",
    icon: "checklist",
    words: {
      yes: "Try again",
      no: "Leave it",
      saidYes: "You said to try again",
      saidNo: "You left the task",
      why: {
        title: "Leave the task?",
        about: "It stays in Linear, and only starts again with your yes.",
      },
    },
    Details: RunDetails,
  }),
  [READ_TWICE]: view<RunWords>({
    group: "Read twice",
    name: "Pull request that two readers didn't find right",
    icon: "message",
    words: {
      no: "Answer",
      saidNo: "You answered",
      why: {
        title: "Your answer",
        about:
          "The task's worker gets it and goes on. Then its pull request is read again, and that reader gets it too.",
      },
    },
    Details: ReadDetails,
  }),
  [PLAN_PAUSED]: view<PausedPlan>({
    group: "Paused plans",
    name: "Plan that's paused",
    icon: "checklist",
    words: { yes: "Go on", saidYes: "You said to go on" },
    Details: PausedDetails,
  }),
  [MERGE_YOURSELF]: view<ToMerge>({
    group: "Merges that are yours",
    name: "Pull request that only you merge",
    icon: "checklist",
    words: {
      no: "Don't merge it",
      saidNo: "You said not to merge it",
      why: {
        title: "Leave it unmerged?",
        about: "The task stops, and only starts again with your yes.",
      },
    },
    Details: MergeDetails,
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
