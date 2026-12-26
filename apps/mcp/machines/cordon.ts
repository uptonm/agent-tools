import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { listCordons, saveCordon, startDrain } from "../db/cordons";
import { progressOf } from "../db/drains";
import { fleet } from "../db/fleet";
import { followDrain, lookSoon } from "../queue/look";
import { knownDestinations, workerMachines } from "./worker-machines";

export const LONGEST_MACHINE_NAME = 200;
export const machineName = z.string().min(1).max(LONGEST_MACHINE_NAME);
export const environmentId = z.string().min(1);

async function targetFor(userId: string, name: string, environment?: string) {
  const [workers, cordons, registered] = await Promise.all([
    workerMachines(userId),
    listCordons(userId),
    fleet(userId),
  ]);
  const matching = knownDestinations(workers, [
    ...registered,
    ...cordons,
  ]).filter((worker) => worker.name === name);
  const target = matching.find((worker) => worker.id === environment);
  if (!target) {
    // Share IDs for the name the caller already knows. IDs in this format
    // can be copied back in a retry without exposing labels from discovery.
    const ids = matching
      .map(({ id }) => id)
      .filter((id) => /^[\w.-]{1,128}$/.test(id));
    throw new ToolError(
      environment === undefined ? "invalid_input" : "not_found",
      ids.length > 0
        ? `Give the T3 Code environment ID for this machine name. Matching IDs: ${ids.join(", ")}.`
        : "No T3 Code destination has that name and environment ID. Check Machines.",
    );
  }
  return target;
}

export async function cordonPlan(
  userId: string,
  name: string,
  cordoned: boolean,
  environment?: string,
) {
  const target = await targetFor(userId, name, environment);
  const changes = cordoned
    ? "New work will wait or go to another machine. Work already running can finish."
    : "This machine will be eligible to start new work again.";
  return {
    description: `T3 Code environment ${JSON.stringify(target.id)}. ${changes}`,
    async apply() {
      await saveCordon(userId, { name, environment: target.id }, cordoned);
      if (!cordoned) lookSoon(userId);
      return { cordoned };
    },
  };
}

export async function drainPlan(
  userId: string,
  name: string,
  environment: string,
) {
  const target = await targetFor(userId, name, environment);
  return {
    description: `Cordon T3 Code environment ${JSON.stringify(target.id)} and ask every running thread to push its branch, note progress and stop. Checkpoints and monitors are recorded in Activity. The machine stays cordoned until you uncordon it.`,
    async apply() {
      const started = await startDrain(
        userId,
        { name, environment: target.id },
        new Date(),
      );
      const drain = await followDrain(started);
      if (!drain)
        throw new ToolError(
          "not_allowed",
          "The machine was uncordoned during the drain.",
        );
      const { zero, running, timedOut, unavailable } = progressOf(drain);
      // Names, branch text and monitor details can contain other agents' words.
      // Only the owner's pages receive those.
      return {
        cordoned: true,
        draining: !zero,
        zero,
        timedOut,
        unavailable,
        outstanding: running.length,
        threads: drain.report?.threads.map(
          ({ state, reason, commit }, index) => ({
            number: index + 1,
            state,
            reason,
            commit,
          }),
        ),
        monitorsToRearm: drain.report?.monitors.length,
        message:
          "Machines and Activity show names, branches and monitors to re-arm. Repeat this call for progress. Use machines_set_cordon with cordoned false to release the machine.",
      };
    },
  };
}
