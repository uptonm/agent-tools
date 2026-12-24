/**
 * What kind of machine it is: how far its agents are apart from the owner and
 * from each other. The page shows this word, and it changes nothing about what
 * anybody may do. "Guarded" comes with the laptop, and isn't here yet.
 */
export type MachineKind =
  /** Agents there can read the owner's sign-in, or nobody has looked. Every machine starts like this. */
  | "open"
  /** Every agent there has a user or a container of its own, and none could become root when its CLI looked. */
  | "separate";

/** A way to become root that the CLI found. Root reads every sign-in on its machine. */
export type RootBy =
  /** It runs as root, and not in a container. */
  | "root"
  /** `sudo` asked it for no password. */
  | "sudo"
  /** It may use Docker, which can start a container as root over the whole machine. */
  | "docker";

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

/** One agent that found a way out makes the whole machine open. So does a machine with no agent of its own: whatever runs there is the owner. */
export function kindOf(agents: readonly Looked[]): MachineKind {
  const isApart = ({ rootBy, readsOwners }: Looked) =>
    rootBy === null && !readsOwners;
  return agents.length > 0 && agents.every(isApart) ? "separate" : "open";
}
