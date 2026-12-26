import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { listCordons, saveCordon } from "../db/cordons";
import { listMachines } from "../db/machines";
import { listSignIns } from "../db/sign-ins";
import { lookSoon } from "../queue/look";
import { workerMachines } from "./worker-machines";

export const LONGEST_MACHINE_NAME = 200;
export const machineName = z.string().min(1).max(LONGEST_MACHINE_NAME);

export async function cordonPlan(
  userId: string,
  name: string,
  cordoned: boolean,
) {
  const [signIns, agents, workers, cordons] = await Promise.all([
    listMachines(userId),
    listSignIns(userId),
    workerMachines(userId),
    listCordons(userId),
  ]);
  const environments = workers
    .filter((worker) => worker.name === name)
    .map(({ id }) => id);
  if (
    environments.length === 0 &&
    !signIns.some((row) => row.name === name && !row.revokedAt) &&
    !agents.some((row) => row.machineName === name) &&
    !cordons.some((row) => row.name === name)
  ) {
    throw new ToolError(
      "not_found",
      "No machine has that exact name on your Machines page.",
    );
  }
  return {
    description: cordoned
      ? "New work will wait or go to another machine. Work already running can finish."
      : "This machine will be eligible to start new work again.",
    async apply() {
      await saveCordon(userId, name, environments, cordoned);
      if (!cordoned) lookSoon(userId);
      return { cordoned };
    },
  };
}
