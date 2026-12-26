import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { type CordonTarget, listCordons, saveCordon } from "../db/cordons";
import { listMachines } from "../db/machines";
import { listSignIns } from "../db/sign-ins";
import { lookSoon } from "../queue/look";
import { knownDestinations, workerMachines } from "./worker-machines";

export const LONGEST_MACHINE_NAME = 200;
export const machineName = z.string().min(1).max(LONGEST_MACHINE_NAME);
export const environmentId = z.string().min(1);

export async function cordonPlan(
  userId: string,
  name: string,
  cordoned: boolean,
  /** Undefined selects by name. Null explicitly selects the CLI sign-in group. */
  environment?: string | null,
) {
  const [signIns, agents, workers, cordons] = await Promise.all([
    listMachines(userId),
    listSignIns(userId),
    workerMachines(userId),
    listCordons(userId),
  ]);
  const matches: CordonTarget[] = knownDestinations(workers, cordons)
    .filter(
      (worker) =>
        worker.name === name &&
        (environment === undefined || worker.id === environment),
    )
    .map(({ id }) => ({ name, environment: id }));
  if (
    typeof environment !== "string" &&
    (signIns.some((row) => row.name === name && !row.revokedAt) ||
      agents.some((row) => row.machineName === name) ||
      cordons.some((row) => row.name === name && row.environment === null))
  )
    matches.push({ name, environment: null });
  if (matches.length > 1)
    throw new ToolError(
      "ambiguous",
      "More than one machine has that name. Choose the machine on Machines or give its T3 Code environment ID.",
    );
  const [target] = matches;
  if (!target) {
    throw new ToolError(
      "not_found",
      "No machine has that exact name on your Machines page.",
    );
  }
  const changes = cordoned
    ? "New work will wait or go to another machine. Work already running can finish."
    : "This machine will be eligible to start new work again.";
  return {
    description:
      target.environment === null
        ? changes
        : `T3 Code environment ${JSON.stringify(target.environment)}. ${changes}`,
    async apply() {
      await saveCordon(userId, target, cordoned);
      if (!cordoned) lookSoon(userId);
      return { cordoned };
    },
  };
}
