import type { DecisionKind } from "./decisions/kind";
import { specs } from "./repo-texts/specs";

/**
 * Every kind of decision, by the name that it's saved with. A name never
 * changes: what waits under a name that isn't here can't be answered.
 *
 * Approvals shows them in this order, after what agents want to do: gates
 * first, then questions, then what failed twice.
 *
 * Each is looked up when it's asked for, and not while this file loads. What a
 * kind does may import `decisions/ask`, which imports this list.
 */
export const decisionKinds: Readonly<Record<string, DecisionKind>> = {
  get specs() {
    return specs.decision;
  },
};
