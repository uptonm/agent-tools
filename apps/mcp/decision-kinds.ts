import type { DecisionKind } from "./decisions/kind";

/**
 * Every kind of decision, by the name that it's saved with. A name never
 * changes: what waits under a name that isn't here can't be answered.
 */
export const decisionKinds: Readonly<Record<string, DecisionKind>> = {};
