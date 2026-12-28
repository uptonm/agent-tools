import type { InlineAlertProps } from "@agent-tools/design-kit";
import type { SavedRequest } from "../../../db/approvals";
import type { ApprovalStatus } from "../../../db/schema/approvals";

interface Outcome {
  /** What became of a request. */
  text: string;
  tone: InlineAlertProps["tone"];
  /** The same in the list, before how long ago. */
  short: string;
}

const OUTCOMES: Record<
  Exclude<ApprovalStatus, "waiting"> | "forgotten",
  Outcome
> = {
  done: {
    text: "Approved, and done.",
    tone: "success",
    short: "You approved",
  },
  forgotten: {
    text: "You approved this, and it ran. What came of it isn't kept any more.",
    tone: "neutral",
    short: "You approved",
  },
  denied: {
    text: "Denied. It didn't run.",
    tone: "neutral",
    short: "You denied",
  },
  expired: {
    text: "Agent Tools expired this request because its deadline passed before anyone answered.",
    tone: "neutral",
    short: "Expired",
  },
  cancelled: {
    text: "This can't run any more, because the agent's access, the service's connection or the tool changed since. It didn't run.",
    tone: "neutral",
    short: "Couldn't run any more",
  },
  running: {
    text: "You approved this already, and it's still running.",
    tone: "neutral",
    short: "You approved",
  },
  unknown: {
    text: "You approved this, but the server stopped before it had an answer. It may have been done.",
    tone: "warning",
    short: "You approved",
  },
};

/** Of a request that the owner can't decide about any more. */
export function outcomeOf({
  status,
  ending,
}: Pick<SavedRequest, "status" | "ending">): Outcome {
  // It was, when it was read. Since then it turned out that it can't run any more.
  if (status === "waiting") return OUTCOMES.cancelled;
  // Only "done" when something still says how it went.
  return OUTCOMES[status === "done" && !ending ? "forgotten" : status];
}

/** Why a press on Approve ran nothing, when the request still waits. */
export const NOT_RUN = {
  changed:
    "Nothing was run, because it would now do something else than what you saw. Look at it again below.",
  refused: "Nothing was run. The request below says why.",
  paused: "Nothing was run, because this agent was paused.",
  askedAgain:
    "Your answer went through, and one more question came back. Nothing was changed yet.",
};
export type NotRun = keyof typeof NOT_RUN;
