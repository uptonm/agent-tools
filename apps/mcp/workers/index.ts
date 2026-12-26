import { t3Code, usageLimits } from "@agent-tools/t3-code";
import { t3CodeWorkers } from "@agent-tools/t3-code/workers";
import { z } from "zod";
import { toolContext } from "../calls/tool-context";
import {
  admitStart,
  blockedBy,
  isCordoned,
  listCordons,
  releaseRefusedLaunch,
} from "../db/cordons";
import { callOnHomeBox } from "../home-box/call";
import { workerMachines } from "../machines/worker-machines";
import type { Workers } from "./workers";

export { MOST_LETTERS as MAX_WORKER_MESSAGE } from "@agent-tools/t3-code/workers";

const limits = z.object({
  providers: z.array(
    z.object({
      provider: z.string(),
      windows: z.array(
        z.object({
          remainingPercent: z.number().min(0).max(100),
          resetsAt: z.iso.datetime({ offset: true }).optional(),
        }),
      ),
    }),
  ),
});

const runner = (userId: string) =>
  t3CodeWorkers(toolContext(userId, t3Code), {
    isCordoned: (machine) => isCordoned(userId, machine),
    admit: (request, machine) => admitStart(userId, request, machine),
    releaseRefused: (request, machine) =>
      releaseRefusedLaunch(userId, request, machine),
  });

/** What runs this user's workers. Another one would go in here, and nowhere else. */
export const workersOf = (
  userId: string,
): Workers & {
  blockedMachines(): Promise<readonly string[]>;
} => ({
  ...runner(userId),
  async blockedMachines() {
    const cordons = await listCordons(userId);
    if (cordons.length === 0) return [];
    const machines = (await workerMachines(userId)).filter(
      ({ canStart }) => canStart,
    );
    // When the T3 Code host is down for maintenance, its saved cordon still
    // explains why no known worker machine is available.
    if (machines.length === 0) return cordons.map(({ name }) => name);
    const blocked = machines.every((machine) => blockedBy(cordons, machine));
    return blocked ? [...new Set(machines.map(({ name }) => name))] : [];
  },
  async usage() {
    const report = limits.safeParse(
      await callOnHomeBox(userId, t3Code, usageLimits, {}),
    );
    return report.success ? report.data.providers : [];
  },
});
