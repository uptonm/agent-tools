import type { RootBy } from "@agent-tools/internal";

/**
 * What kind of machine it is: how far its agents are apart from the owner and
 * from each other. The page shows this word, and it changes nothing about what
 * anybody may do. What the owner set decides it. What the agents' CLIs found
 * is only shown, and can only keep a machine from being "separate". The
 * owner's word for that ends when another agent is let in there: see
 * `forgetSeparateOn` in `db/separate.ts`.
 */
export type MachineKind =
  /** A sign-in there counts as the owner, so what uses it does too. */
  | "open"
  /** The same, and the owner said that every agent there has a user or a container of its own, and no agent's CLI found anything against that. */
  | "separate"
  /** No sign-in there counts as the owner. A call without an agent's name is "Unnamed", an agent with what the owner picked. */
  | "guarded";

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
  /** Whether it could read a sign-in of the owner's that still counts as them. */
  readonly readsOwners: boolean;
}

/** Two under one user can read each other's sign-in. In containers, nobody can tell from here whether it's the same one: see `mayShareContainer`. */
const shareUser = (one: Looked, other: Looked) =>
  one !== other &&
  one.runsAs === other.runsAs &&
  !one.inContainer &&
  !other.inContainer;

/**
 * What keeps one agent from being apart, among the agents of its machine that
 * are still in. Empty when its CLI found nothing. The page says each of these
 * in words, so the word and its reasons come from the same place.
 */
export const waysOutOf = <Agent extends Looked>(
  agent: Agent,
  agents: readonly Agent[],
) => ({
  rootBy: agent.rootBy,
  readsOwners: agent.readsOwners,
  sharesUserWith: agents.filter((other) => shareUser(agent, other)),
});

/**
 * Whether what the CLIs of a machine's agents found speaks against calling it
 * separate: one of those that are still in found a way out. With no agent
 * there, nothing was found, so nothing speaks against it.
 */
export const speaksAgainstSeparate = (agents: readonly Looked[]): boolean =>
  agents.some((agent) => {
    const { rootBy, readsOwners, sharesUserWith } = waysOutOf(agent, agents);
    return rootBy !== null || readsOwners || sharesUserWith.length > 0;
  });

/** What the owner set for a machine. Nothing here is an agent's word. */
export interface OwnerSet {
  /** Whether a sign-in there counts as them: one of their own that works, with that machine's name or one that an agent there could read. */
  readonly countsAsOwner: boolean;
  /** Whether they said, for each of those sign-ins, that the agents there are kept apart. */
  readonly saysSeparate: boolean;
}

/**
 * Guarded when no sign-in there counts as the owner: an agent that can become
 * root there doesn't get to be them by it. One that could read a working
 * sign-in of theirs does, so the caller counts that as a sign-in there.
 *
 * Otherwise it's open. It's separate only when its owner said so, and only
 * while there's an agent and nothing that was found speaks against it. What an
 * agent says about itself never makes a machine separate: it can only make it
 * open again.
 */
export const kindOf = (
  agents: readonly Looked[],
  { countsAsOwner, saysSeparate }: OwnerSet,
): MachineKind =>
  !countsAsOwner
    ? "guarded"
    : saysSeparate && agents.length > 0 && !speaksAgainstSeparate(agents)
      ? "separate"
      : "open";

/** What the page says instead of guessing: both say they're in a container, as the same user. If it's one container, they can read each other's sign-in. */
export const mayShareContainer = (one: Looked, other: Looked) =>
  one !== other &&
  one.runsAs === other.runsAs &&
  one.inContainer &&
  other.inContainer;
