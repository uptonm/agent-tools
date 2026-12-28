import type { DecisionKind } from "./decisions/kind";
import {
  MESSAGE_UPDATE,
  QUESTION,
  questionKind,
  TASK,
  taskKind,
} from "./messages/kinds";
import {
  failedTwice,
  mergeYourself,
  planPaused,
  readTwice,
  runAsks,
  startPlan,
} from "./queue/kinds";
import { taskPaused } from "./queue/pause-task";
import {
  FAILED_TWICE,
  MERGE_YOURSELF,
  PLAN_PAUSED,
  READ_TWICE,
  RUN_ASKS,
  START_PLAN,
  TASK_PAUSED,
  WORKER_UPDATE,
} from "./queue/runs";
import { SPEC_ACCEPTED } from "./repo-texts/review";
import { specs } from "./repo-texts/specs";

/**
 * Every kind of decision, by the name that it's saved with. A name never
 * changes: what waits under a name that isn't here can't be answered.
 *
 * Approvals shows them in this order, after what agents want to do: gates
 * first, then questions, then what the queue's runs need.
 */
export const decisionKinds: Readonly<Record<string, DecisionKind>> = {
  specs: specs.decision,
  [SPEC_ACCEPTED]: { show: async () => undefined },
  [TASK_PAUSED]: taskPaused,
  [START_PLAN]: startPlan as DecisionKind,
  [QUESTION]: questionKind,
  [TASK]: taskKind,
  [RUN_ASKS]: runAsks as DecisionKind,
  [FAILED_TWICE]: failedTwice as DecisionKind,
  [READ_TWICE]: readTwice as DecisionKind,
  [PLAN_PAUSED]: planPaused as DecisionKind,
  [MERGE_YOURSELF]: mergeYourself as DecisionKind,
  [WORKER_UPDATE]: { show: async () => undefined },
  [MESSAGE_UPDATE]: { show: async () => undefined },
};
