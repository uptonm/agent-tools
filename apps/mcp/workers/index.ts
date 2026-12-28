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
import { fleet } from "../db/fleet";
import { callOnHomeBox } from "../home-box/call";
import { relayFor } from "../home-box/relay";
import { workerMachines } from "../machines/worker-machines";
import type { Workers } from "./workers";

export { MOST_LETTERS as MAX_WORKER_MESSAGE } from "@agent-tools/t3-code/workers";

const limits = z.object({
  providers: z.array(
    z.object({
      provider: z.string(),
      checkedAt: z.iso.datetime({ offset: true }).optional(),
      windows: z.array(
        z.object({
          remainingPercent: z.number().min(0).max(100),
          resetsAt: z.iso.datetime({ offset: true }).optional(),
          windowDurationMins: z.int().nonnegative().optional(),
        }),
      ),
    }),
  ),
});

const runner = (userId: string) =>
  t3CodeWorkers(toolContext(userId, t3Code), {
    relay: relayFor(userId),
    isCordoned: (machine) => isCordoned(userId, machine),
    admit: (request, machine) => admitStart(userId, request, machine),
    releaseRefused: (request, machine) =>
      releaseRefusedLaunch(userId, request, machine),
    async eligible(machine, primary) {
      const machines = await fleet(userId);
      if (machines.length > 0) {
        const registered = machines.find(
          ({ environment }) => environment === machine.id,
        );
        return (
          registered !== undefined &&
          (registered.primary ||
            machine.system !== "darwin" ||
            registered.powerRequired)
        );
      }
      // Preserve existing Linux and Windows destinations. A Mac link takes
      // queue work only after the owner registers it. A link listing has no
      // OS, so decide again on the destination's own reply before launch.
      return (
        primary ||
        machine.system === undefined ||
        machine.system === "linux" ||
        machine.system === "win32"
      );
    },
  });

/** What runs this user's workers. Another one would go in here, and nowhere else. */
export const workersOf = (
  userId: string,
): Workers &
  Pick<ReturnType<typeof runner>, "inventory" | "repository"> & {
    blockedMachines(): Promise<readonly string[]>;
  } => ({
  ...runner(userId),
  async blockedMachines() {
    const [saved, registered] = await Promise.all([
      listCordons(userId),
      fleet(userId),
    ]);
    const configured = new Set(
      registered.map(({ environment }) => environment),
    );
    const isEligible = (id: string) =>
      configured.size === 0 || configured.has(id);
    const cordons = saved.filter(({ environment }) => isEligible(environment));
    if (cordons.length === 0) return [];
    const machines = (await workerMachines(userId)).filter(
      ({ id, canStart }) => canStart && isEligible(id),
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
