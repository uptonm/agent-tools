import type { DecisionKind } from "./decisions/kind";
import { QUESTION, questionKind, TASK, taskKind } from "./messages/kinds";
import { specs } from "./repo-texts/specs";
import { FAILED_TWICE, failedTwice } from "./work/failed-twice";

/**
 * Every kind of decision, by the name that it's saved with. A name never
 * changes: what waits under a name that isn't here can't be answered.
 *
 * Approvals shows them in this order, after what agents want to do: gates
 * first, then questions, then what failed twice.
 */
export const decisionKinds: Readonly<Record<string, DecisionKind>> = {
  specs: specs.decision,
  [QUESTION]: questionKind,
  [TASK]: taskKind,
  [FAILED_TWICE]: failedTwice as DecisionKind,
};
