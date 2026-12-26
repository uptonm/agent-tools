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
  environment: string,
) {
  const [workers, cordons] = await Promise.all([
    workerMachines(userId),
    listCordons(userId),
  ]);
  const target = knownDestinations(workers, cordons).find(
    (worker) => worker.id === environment && worker.name === name,
  );
  if (!target) {
    throw new ToolError(
      "not_found",
      "No T3 Code destination has that name and environment ID. Check Machines.",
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
