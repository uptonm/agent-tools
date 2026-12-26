import type { Decision } from "../db/decisions";
import { decisionKinds } from "../decision-kinds";
import type { Answered, Asked, DecisionKind } from "./kind";

/** What this version can show and carry out. Others stay as they are, such as after a rollback. */
export const kindNames = (): string[] => Object.keys(decisionKinds);

export const kindOf = ({
  kind,
}: Pick<Decision, "kind">): DecisionKind | undefined =>
  Object.hasOwn(decisionKinds, kind) ? decisionKinds[kind] : undefined;

/** What the owner answered. Undefined when nobody did, and once they dropped it. */
export function saidIn({ saved }: Decision): Answered | undefined {
  const { answer, words = "" } = saved ?? {};
  if (answer === "yes" || answer === "no") return { answer };
  return answer === "choice" ? { answer, choice: words } : undefined;
}

export function askedOf(decision: Decision): Asked {
  const { userId, id, about, saved, context } = decision;
  const said = saidIn(decision);
  return {
    ...{ userId, id, about, context },
    ...(saved?.version !== undefined && { version: saved.version }),
    ...(said && { said }),
  };
}
