import { listAgents } from "../../../db/agents";
import { listMachines } from "../../../db/machines";
import { listSignIns } from "../../../db/sign-ins";
import {
  kindOf,
  type Looked,
  type MachineKind,
  mayShareContainer,
  speaksAgainstSeparate,
  waysOutOf,
} from "../../../sign-ins/kind";

/** A sign-in of the owner's own, or Home Connection's. */
export type OwnSignIn = Awaited<ReturnType<typeof listMachines>>[number];

/** An agent that's in, with the sign-in that says which machine it's on. */
export interface AgentOn extends Looked {
  readonly id: string;
  readonly name: string;
  /** What it says about where it runs: see `AgentPlace`. */
  readonly returnsTo: string;
  readonly lastSeenAt: Date | null;
  /** The sign-ins of the owner's that its CLI could read, and only those that work. */
  readonly reads: readonly OwnSignIn[];
}

/**
 * All that has the same name for its machine. Only for showing them together:
 * the owner's sign-ins said that name when they connected, and each agent says
 * it by itself, wherever it runs. Nothing ends or opens because of it.
 */
export interface OnMachine {
  readonly name: string;
  readonly system: string;
  /** Those that work, newest first. Everything that uses one counts as the owner. */
  readonly yours: readonly OwnSignIn[];
  /** Those that work and are only for Home Connection. */
  readonly homeConnection: readonly OwnSignIn[];
  readonly agents: readonly AgentOn[];
  readonly kind: MachineKind;
  /** Whether what the agents' CLIs found speaks against calling it separate. */
  readonly speaksAgainstSeparate: boolean;
  /** When anybody there last called. Null when nobody has. */
  readonly lastSeenAt: Date | null;
}

const latest = (dates: readonly (Date | null)[]) =>
  dates.reduce<Date | null>(
    (last, date) => (date && (!last || date > last) ? date : last),
    null,
  );

/** The owner's machines by name, with everyone who's signed in on each. Names are the same only if they're exactly the same. */
export async function listOnMachines(userId: string): Promise<{
  machines: OnMachine[];
  /** Sign-ins of the owner's that no longer work. */
  revoked: OwnSignIn[];
}> {
  const [own, agents, signIns] = await Promise.all([
    listMachines(userId),
    listAgents(userId),
    listSignIns(userId),
  ]);
  const working = own.filter(({ revokedAt }) => !revokedAt);
  const agentsOn = signIns.flatMap((signIn): (AgentOn & { on: string })[] => {
    const agent = agents.find(({ id }) => id === signIn.agentId);
    // One that's out has no sign-in. A row that's left from the version before doesn't count.
    if (!agent || agent.disconnectedAt) return [];
    const reads = working.filter(({ id }) =>
      signIn.readMachineIds.includes(id),
    );
    return [
      {
        on: signIn.machineName,
        id: agent.id,
        name: agent.name,
        returnsTo: agent.returnsTo,
        lastSeenAt: agent.lastSeenAt,
        checkedAt: signIn.checkedAt,
        runsAs: signIn.runsAs,
        inContainer: signIn.inContainer,
        rootBy: signIn.rootBy,
        reads,
        readsOwners: reads.length > 0,
      },
    ];
  });
  const names = new Set([
    ...working.map(({ name }) => name),
    ...agentsOn.map(({ on }) => on),
  ]);
  const machines = [...names].map((name): OnMachine => {
    const all = working.filter((machine) => machine.name === name);
    const there = agentsOn.filter(({ on }) => on === name);
    const system =
      all[0]?.system ??
      signIns.find(({ machineName }) => machineName === name)?.system ??
      "";
    return {
      name,
      system,
      yours: all.filter(({ isHomeConnection }) => !isHomeConnection),
      homeConnection: all.filter(({ isHomeConnection }) => isHomeConnection),
      agents: there,
      // The owner can't say yet that a machine is separate. That comes with "Guarded".
      kind: kindOf(there, false),
      speaksAgainstSeparate: speaksAgainstSeparate(there),
      lastSeenAt: latest(
        [...all, ...there].map(({ lastSeenAt }) => lastSeenAt),
      ),
    };
  });
  return { machines, revoked: own.filter(({ revokedAt }) => revokedAt) };
}

/** The address of a machine's page. Its name is anything, so it's never a part of the path. */
export const pageOf = (name: string, more: Record<string, string> = {}) =>
  `/machines/one?${new URLSearchParams({ name, ...more })}`;

/** Pairs of agents that both say they're in a container, as the same user. Each pair once. */
export const pairsInContainers = (agents: readonly AgentOn[]) =>
  agents.flatMap((one, index) =>
    agents
      .slice(index + 1)
      .filter((other) => mayShareContainer(one, other))
      .map((other) => [one, other] as const),
  );

/** Pairs that say they run as the same user, outside a container. Each pair once. */
export const pairsUnderOneUser = (agents: readonly AgentOn[]) =>
  agents.flatMap((one, index) =>
    waysOutOf(one, agents)
      .sharesUserWith.filter((other) => agents.indexOf(other) > index)
      .map((other) => [one, other] as const),
  );
