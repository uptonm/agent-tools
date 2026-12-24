import type { Decision } from "../db/decisions";
import { decisionKinds } from "../decision-kinds";
import type { Asked, DecisionKind } from "./kind";

/** What this version can show and carry out. Others stay as they are, such as after a rollback. */
export const kindNames = (): string[] => Object.keys(decisionKinds);

export const kindOf = ({
  kind,
}: Pick<Decision, "kind">): DecisionKind | undefined =>
  Object.hasOwn(decisionKinds, kind) ? decisionKinds[kind] : undefined;

export const askedOf = ({ userId, id, about, saved }: Decision): Asked => ({
  userId,
  id,
  about,
  ...(saved?.version !== undefined && { version: saved.version }),
});
