import { listAgentProfiles, profileName } from "../../../db/agent-profiles";
import { listAgents } from "../../../db/agents";
import { listMachines } from "../../../db/machines";
import { listSaidSeparate } from "../../../db/separate";
import { listSignIns } from "../../../db/sign-ins";
import {
  type WorkerPlaces,
  workerPlaces,
} from "../../../machines/worker-machines";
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
  readonly picture?: string | null | undefined;
  /** What it says about where it runs: see `AgentPlace`. */
  readonly returnsTo: string;
  readonly lastSeenAt: Date | null;
  /** The sign-ins of the owner's that its CLI could read, and only those that work. */
  readonly reads: readonly OwnSignIn[];
  /** Whether its CLI could read a sign-in that counts as "Unnamed" by now. */
  readonly readsUnnamed: boolean;
}

/**
 * A sign-in that was the owner's own, and counts as the machine's "Unnamed"
 * since they said so. It's an agent's, with the token that it had before.
 */
export interface UnnamedSignIn {
  /** Of the sign-in that it was: its row in `machines`, which is signed out. */
  readonly id: string;
  /** The agent "Unnamed" that it belongs to. All of them on one machine have the same. */
  readonly agentId: string;
  /** When it was connected, as the owner's or as this. */
  readonly signedInAt: Date;
  /** Since when it counts as Unnamed. */
  readonly since: Date;
  /** When Unnamed last called, with this sign-in or another of its own there. */
  readonly lastSeenAt: Date | null;
}

/**
 * All that has the same name for its machine. Only for showing them together:
 * the owner's sign-ins said that name when they connected, and each agent says
 * it by itself, wherever it runs. Nothing ends or opens because of it.
 */
export interface OnMachine {
  readonly name: string;
  readonly environment?: string;
  readonly cordoned: boolean;
  readonly places?: WorkerPlaces;
  readonly system: string;
  /** Those that work, newest first. Everything that uses one counts as the owner. */
  readonly yours: readonly OwnSignIn[];
  /** Those that work and are only for Home Connection. */
  readonly homeConnection: readonly OwnSignIn[];
  /** Those that were the owner's and count as "Unnamed". */
  readonly unnamed: readonly UnnamedSignIn[];
  /** The agents that asked with a name of their own. */
  readonly agents: readonly AgentOn[];
  readonly kind: MachineKind;
  /** Whether what the agents' CLIs found speaks against calling it separate. */
  readonly speaksAgainstSeparate: boolean;
  /** When the owner said that it's separate, for every sign-in of their own that's there now. Null when they didn't. */
  readonly saidSeparateAt: Date | null;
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
  /** Sign-ins of the owner's that no longer work for anybody. One that counts as Unnamed isn't among them: it works, as an agent's. */
  revoked: OwnSignIn[];
}> {
  const [own, agents, signIns, said, places, profiles] = await Promise.all([
    listMachines(userId),
    listAgents(userId),
    listSignIns(userId),
    listSaidSeparate(userId),
    workerPlaces(userId),
    listAgentProfiles(userId),
  ]);
  const working = own.filter(({ revokedAt }) => !revokedAt);
  // One that's out has no sign-in. A row that's left from the version before doesn't count.
  const inNow = signIns.flatMap((signIn) => {
    const agent = agents.find(({ id }) => id === signIn.agentId);
    return agent && !agent.disconnectedAt ? [{ signIn, agent }] : [];
  });
  const unnamedOn = inNow.flatMap(
    ({ signIn, agent }): (UnnamedSignIn & { on: string })[] => {
      const was = own.find(({ id }) => id === signIn.fromMachineId);
      if (!was) return [];
      return [
        {
          on: signIn.machineName,
          id: was.id,
          agentId: agent.id,
          signedInAt: was.createdAt,
          since: signIn.createdAt,
          lastSeenAt: agent.lastSeenAt,
        },
      ];
    },
  );
  const countsAsUnnamed = new Set(unnamedOn.map(({ id }) => id));
  const agentsOn = inNow.flatMap(
    ({ signIn, agent }): (AgentOn & { on: string })[] => {
      const { runsAs, inContainer, checkedAt } = signIn;
      // Only what an agent's own CLI said. A sign-in that was the owner's has none of it.
      if (signIn.fromMachineId || !checkedAt) return [];
      if (runsAs === null || inContainer === null) return [];
      const reads = working.filter(({ id }) =>
        signIn.readMachineIds.includes(id),
      );
      return [
        {
          on: signIn.machineName,
          id: agent.id,
          name: profileName(agent.name, profiles.get(agent.id)),
          picture: profiles.get(agent.id)?.picture,
          returnsTo: agent.returnsTo,
          lastSeenAt: agent.lastSeenAt,
          checkedAt,
          runsAs,
          inContainer,
          rootBy: signIn.rootBy,
          reads,
          readsOwners: reads.length > 0,
          readsUnnamed: signIn.readMachineIds.some((id) =>
            countsAsUnnamed.has(id),
          ),
        },
      ];
    },
  );
  const names = new Set([
    ...working.map(({ name }) => name),
    ...agentsOn.map(({ on }) => on),
    ...unnamedOn.map(({ on }) => on),
  ]);
  const machines = [...names].map((name): OnMachine => {
    const all = working.filter((machine) => machine.name === name);
    const yours = all.filter(({ isHomeConnection }) => !isHomeConnection);
    const there = agentsOn.filter(({ on }) => on === name);
    const unnamed = unnamedOn.filter(({ on }) => on === name);
    const system =
      all[0]?.system ??
      signIns.find(({ machineName }) => machineName === name)?.system ??
      "";
    // His word covers the machine only when it covers every sign-in of his that's there now.
    const saidFor = yours.map(
      ({ id }) => said.find(({ machineId }) => machineId === id)?.saidAt,
    );
    const saidSeparateAt =
      yours.length > 0 && saidFor.every((at) => at !== undefined)
        ? latest(saidFor.map((at) => at ?? null))
        : null;
    return {
      name,
      cordoned: false,
      system,
      yours,
      homeConnection: all.filter(({ isHomeConnection }) => isHomeConnection),
      unnamed,
      agents: there,
      kind: kindOf(there, {
        // Also one with another machine's name, which an agent here could read: with it, that agent could act as the owner.
        countsAsOwner:
          yours.length > 0 || there.some(({ readsOwners }) => readsOwners),
        saysSeparate: saidSeparateAt !== null,
      }),
      speaksAgainstSeparate: speaksAgainstSeparate(there),
      saidSeparateAt,
      lastSeenAt: latest(
        [...all, ...there, ...unnamed].map(({ lastSeenAt }) => lastSeenAt),
      ),
    };
  });
  for (const place of places) {
    machines.push({
      name: place.name,
      environment: place.id,
      places: place,
      system: place.system || "T3 Code",
      cordoned: place.cordoned,
      yours: [],
      homeConnection: [],
      unnamed: [],
      agents: [],
      kind: "guarded",
      speaksAgainstSeparate: false,
      saidSeparateAt: null,
      lastSeenAt: null,
    });
  }
  return {
    machines,
    revoked: own.filter(
      ({ id, revokedAt }) => revokedAt && !countsAsUnnamed.has(id),
    ),
  };
}

/** The address of a machine's page. Its name is anything, so it's never a part of the path. */
export const pageOf = (name: string, more: Record<string, string> = {}) =>
  `/machines/one?${new URLSearchParams({ name, ...more })}`;

export const workerMachinePage = ({ id, name }: WorkerPlaces) =>
  pageOf(name, { environment: id });

/** Where the owner makes their sign-ins on a machine count as "Unnamed", after reading what that changes. */
export const guardPageOf = (name: string, more: Record<string, string> = {}) =>
  `/machines/one/guard?${new URLSearchParams({ name, ...more })}`;

/** A machine's name is what a CLI said, and no longer than this. A longer one is no machine's. */
export const LONGEST_NAME = 100;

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
