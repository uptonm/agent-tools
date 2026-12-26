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
  const matches = knownDestinations(workers, cordons).filter(
    (worker) =>
      worker.name === name &&
      (environment === undefined || worker.id === environment),
  );
  if (matches.length > 1)
    throw new ToolError(
      "ambiguous",
      "More than one machine has that name. Choose the machine on Machines or give its T3 Code environment ID.",
    );
  const [target] = matches;
  if (
    !target ||
    (environment === undefined && !workers.some(({ id }) => id === target.id))
  ) {
    throw new ToolError(
      "not_found",
      "No T3 Code destination could be resolved. Choose its environment on Machines.",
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
