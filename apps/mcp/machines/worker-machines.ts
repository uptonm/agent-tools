import { createHash } from "node:crypto";
import { t3Code } from "@agent-tools/t3-code";
import {
  t3CodeMachines,
  t3CodeWorkerMachine,
} from "@agent-tools/t3-code/workers";
import { toolContext } from "../calls/tool-context";
import { type CordonTarget, listCordons } from "../db/cordons";
import { currentDrains, progressOf } from "../db/drains";
import {
  DRAIN_TIMEOUT_MS,
  destinationOf,
  fleet,
  occupied,
  powerStates,
} from "../db/fleet";
import { listRuns, readSettings } from "../db/queue";

interface DiscoveredMachine {
  readonly id: string;
  readonly name: string;
  readonly canStart: boolean;
  readonly primary?: boolean;
  readonly online?: boolean;
  readonly system?: string;
}

/** Worker destinations also appear on Machines when nobody has signed in via the CLI. */
export const workerMachines = (
  userId: string,
): Promise<readonly DiscoveredMachine[]> =>
  t3CodeMachines(toolContext(userId, t3Code)).catch(() => []);

export const verifyWorkerMachine = (userId: string, environment: string) =>
  t3CodeWorkerMachine(toolContext(userId, t3Code), environment);

/** A saved destination stays selectable when it is disconnected or offline. */
export function knownDestinations(
  workers: readonly { id: string; name: string }[],
  cordons: readonly CordonTarget[],
) {
  const byId = new Map(
    cordons.map(({ environment, name }) => [environment, name] as const),
  );
  for (const { id, name } of workers) byId.set(id, name);
  return [...byId].map(([id, name]) => ({ id, name }));
}

/** Shared by Machines and Tasks, using the same occupants as dispatch. */
export async function workerPlaces(
  userId: string,
  discovered = workerMachines(userId),
  active = listRuns(userId, new Date()),
) {
  const now = new Date();
  const [known, registered, cordons, settings, runs, power, drains] =
    await Promise.all([
      discovered,
      fleet(userId),
      listCordons(userId),
      readSettings(userId),
      active,
      powerStates(userId),
      currentDrains(userId),
    ]);
  const primary =
    registered.find((one) => one.primary)?.environment ??
    known.find((one) => one.primary)?.id;
  const busy = await occupied(userId, primary ?? "");
  return knownDestinations(known, [...registered, ...cordons]).map(
    ({ id, name }) => {
      const observed = known.find((one) => one.id === id);
      const configured = registered.find((one) => one.environment === id);
      const cordon = cordons.find((one) => one.environment === id);
      const drain = drains.find((one) => one.environment === id);
      const powerState = power.find((one) => one.environment === id)?.state;
      const occupants = busy.filter(({ environment }) => environment === id);
      const running = runs.filter(
        (run) =>
          run.endedAt === null && destinationOf(run, primary ?? "") === id,
      );
      const checkpointed = running.filter(
        ({ state }) => state === "checkpoint",
      );
      const runsAtMachine = new Map(running.map((run) => [run.id, run]));
      const progress = drain ? progressOf(drain, now.getTime()) : undefined;
      const threads = drain?.report?.threads ?? [];
      const byThread = new Map(
        running.map((run) => [
          run.workerRun?.slice(id.length + 1) ?? run.id,
          run,
        ]),
      );
      const reported = threads.map(({ id, ...thread }) => {
        const run = byThread.get(id);
        return {
          ...thread,
          key: createHash("sha256").update(id).digest("hex"),
          name: run ? runName(run) : thread.name,
          model: run?.model,
        };
      });
      const reportedRuns = new Set(
        threads.map(({ id }) => byThread.get(id)?.id),
      );
      const checkpoints = threads.filter(({ state }) => state === "checkpoint");
      const work = occupants.flatMap(({ id }) => {
        const run = runsAtMachine.get(id);
        return run
          ? [
              {
                key: run.id,
                name: runName(run),
                model: run.model,
                starting: !run.workerRun,
              },
            ]
          : [];
      });
      const automaticDrainTimedOut =
        powerState === "draining" &&
        running.some(
          ({ state, checkpointAskedAt }) =>
            state === "works" &&
            checkpointAskedAt !== null &&
            now.getTime() - checkpointAskedAt.getTime() >= DRAIN_TIMEOUT_MS,
        );
      return {
        id,
        name,
        system: observed?.system,
        busy: occupants.length,
        cordoned: !!cordon,
        primary: id === primary,
        capacity: id === primary ? settings.workers : configured?.capacity,
        online: observed?.online ?? observed?.canStart ?? false,
        canStart: observed?.canStart ?? false,
        draining:
          Boolean(drain || cordon?.drainAt) || powerState === "draining",
        powerManaged: powerState !== undefined,
        powerMissing: powerState === "missing",
        powerPaired: Boolean(configured?.powerTokenHash),
        drain,
        timedOut: progress
          ? progress.timedOut
          : automaticDrainTimedOut ||
            (!!cordon?.drainAt &&
              occupants.length > 0 &&
              now.getTime() - cordon.drainAt.getTime() >= DRAIN_TIMEOUT_MS),
        active: occupants.flatMap(
          ({ id }) => runsAtMachine.get(id)?.task ?? [],
        ),
        work,
        reported,
        unreportedWork: work.filter(({ key }) => !reportedRuns.has(key)),
        stuck: progress
          ? reported.filter(
              ({ state }) => state === "running" || state === "unresolved",
            )
          : undefined,
        checkpoints:
          progress && !progress.unavailable
            ? {
                saved: checkpoints.length,
                total: checkpoints.length + progress.running.length,
              }
            : undefined,
        waiting: running
          .filter(({ state }) => state === "asks")
          .map(({ task }) => task),
        checkpointed: checkpointed.map(
          ({ task, checkpointBranch, checkpointCommit }) => ({
            task,
            branch: checkpointBranch,
            commit: checkpointCommit,
          }),
        ),
      };
    },
  );
}

export type WorkerPlaces = Awaited<ReturnType<typeof workerPlaces>>[number];

function runName({ text, task }: { text: string; task: string }) {
  // The builder's saved prompt starts with the task and the title used for that try.
  const first = text.split("\n", 1)[0];
  return first?.startsWith(`${task} `) ? first : task;
}

export function availability(machine: WorkerPlaces): string {
  if (machine.timedOut) return "Drain timed out";
  if (machine.drain)
    return progressOf(machine.drain).zero ? "Drained" : "Draining";
  if (machine.draining) return machine.busy === 0 ? "Drained" : "Draining";
  if (machine.cordoned) return "Cordoned";
  if (!machine.online) return "Offline";
  if (machine.powerMissing) return "Waiting for power helper";
  if (!machine.canStart) return "Worker access unavailable";
  return machine.capacity === undefined ? "Not registered" : "Online";
}
