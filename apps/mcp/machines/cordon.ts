import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { listCordons, saveCordon } from "../db/cordons";
import { lookSoon } from "../queue/look";
import { knownDestinations, workerMachines } from "./worker-machines";

export const LONGEST_MACHINE_NAME = 200;
export const machineName = z.string().min(1).max(LONGEST_MACHINE_NAME);
export const environmentId = z.string().min(1);

export async function cordonPlan(
  userId: string,
  name: string,
  cordoned: boolean,
  environment?: string,
) {
  const [workers, cordons] = await Promise.all([
    workerMachines(userId),
    listCordons(userId),
  ]);
  const matching = knownDestinations(workers, cordons).filter(
    (worker) => worker.name === name,
  );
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
