import type { RootBy } from "../db/schema/sign-ins";

/**
 * What kind of machine it is: how far its agents are apart from the owner and
 * from each other. The page shows this word, and it changes nothing about what
 * anybody may do. "Guarded" comes with the laptop, and isn't here yet.
 */
export type MachineKind =
  /** Agents there can read the owner's sign-in or each other's, or nobody has looked. Every machine starts like this. */
  | "open"
  /** Every agent there has a user or a container of its own, and none could become root when its CLI looked. */
  | "separate";

/**
 * What an agent's own CLI found where it runs, when it asked to be connected.
 * All of it is a claim, because an agent could lie. And it's only what was
 * true then: "found nothing" never means "can't".
 */
export interface Looked {
  readonly checkedAt: Date;
  /** The user that it says it runs as. */
  readonly runsAs: string;
  readonly inContainer: boolean;
  /** Null when it found no way. */
  readonly rootBy: RootBy | null;
  /** Whether it could read a sign-in of the owner's that still works. */
  readonly readsOwners: boolean;
}

/** Two under one user can read each other's sign-in. In containers, nobody can tell from here whether it's the same one: see `mayShareContainer`. */
const shareUser = (one: Looked, other: Looked) =>
  one !== other &&
  one.runsAs === other.runsAs &&
  !one.inContainer &&
  !other.inContainer;

/**
 * The agents of one machine that are still in. One that found a way out makes
 * the whole machine open. So does a machine with no agent of its own: whatever
 * runs there is the owner.
 */
export function kindOf(agents: readonly Looked[]): MachineKind {
  const isApart = (agent: Looked) =>
    agent.rootBy === null &&
    !agent.readsOwners &&
    !agents.some((other) => shareUser(agent, other));
  return agents.length > 0 && agents.every(isApart) ? "separate" : "open";
}

/** What the page says instead of guessing: both say they're in a container, as the same user. If it's one container, they can read each other's sign-in. */
export const mayShareContainer = (one: Looked, other: Looked) =>
  one !== other &&
  one.runsAs === other.runsAs &&
  one.inContainer &&
  other.inContainer;
