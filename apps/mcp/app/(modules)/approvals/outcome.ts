import type { InlineAlertProps } from "@agent-tools/design-kit";
import type { ApprovalStatus } from "../../../db/schema";

interface Outcome {
  /** What became of a request. */
  text: string;
  tone: InlineAlertProps["tone"];
  /** The same in the list, before how long ago. */
  short: string;
}

/** Of every request that the owner can't decide about any more. */
export const OUTCOMES: Record<Exclude<ApprovalStatus, "waiting">, Outcome> = {
  done: {
    text: "Approved, and done.",
    tone: "success",
    short: "You approved",
  },
  denied: {
    text: "Denied. Nothing was changed.",
    tone: "neutral",
    short: "You denied",
  },
  expired: {
    text: "This ran out before you decided. Nothing was changed.",
    tone: "neutral",
    short: "Ran out of time",
  },
  cancelled: {
    text: "This can't run any more, because the agent's access or the service's connection changed since. Nothing was changed.",
    tone: "neutral",
    short: "Couldn't run any more",
  },
  running: {
    text: "You approved this already, and it's still running.",
    tone: "neutral",
    short: "You approved",
  },
  unknown: {
    text: "You approved this, but the server stopped before it had an answer. It may have been done, so check that first.",
    tone: "warning",
    short: "You approved",
  },
};

/** Why a press on Approve ran nothing, when the request still waits. */
export const NOT_RUN = {
  changed:
    "Nothing was run, because it would now do something else than what you saw. Look at it again below.",
  refused: "Nothing was run. The request below says why.",
};
export type NotRun = keyof typeof NOT_RUN;
