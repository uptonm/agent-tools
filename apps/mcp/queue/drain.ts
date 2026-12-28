import { MachineCordoned, NotSure } from "@agent-tools/internal";
import { listCordons, resumeInPlace, whileDraining } from "../db/cordons";
import { currentDrains, type Drain } from "../db/drains";
import { destinationOf, powerStates } from "../db/fleet";
import {
  changeRun,
  ensureWorkerSession,
  finishKilledRun,
  type Run,
} from "../db/queue";
import { workersOf } from "../workers";
import type { WorkerNow } from "../workers/workers";
import { putBack } from "./linear";
import { isHeld } from "./runs";
import { WORKER_RULES } from "./text";

export async function drainsOf(userId: string) {
  const [manual, power, activity] = await Promise.all([
    listCordons(userId),
    powerStates(userId),
    currentDrains(userId),
  ]);
  const held = new Set([
    ...manual
      .filter(({ drainAt }) => drainAt)
      .map(({ environment }) => environment),
    ...power
      .filter(({ state }) => state === "draining")
      .map(({ environment }) => environment),
  ]);
  return {
    held,
    manual: new Map(activity.map((drain) => [drain.environment, drain])),
  };
}

/** A saved checkpoint holds the original thread and worktree until it can resume. */
export async function lookAtCheckpoint(
  run: Run,
  drains: Awaited<ReturnType<typeof drainsOf>>,
  now: Date,
  resumeAllowed: boolean,
  observed?: { drain: Drain; current: WorkerNow },
): Promise<boolean> {
  const { userId, workerRun, checkpointedAt, checkpointAskedAt, resumedAt } =
    run;
  if (!workerRun) return false;
  const environment = destinationOf(run, "");
  const takingCheckpoint = !!run.runPausedAt || drains.held.has(environment);
  const workers = workersOf(userId);
  if (run.state === "checkpoint" || resumedAt) {
    if (
      !workers.resume ||
      !checkpointedAt ||
      takingCheckpoint ||
      !resumeAllowed ||
      (await isHeld(userId, run.plan))
    )
      return true;
    if (
      !resumedAt &&
      !(await resumeInPlace(
        run,
        {
          state: "works",
          resumedAt: now,
          workerTurn: null,
          heardAt: now,
          toldAt: null,
        },
        true,
      ))
    )
      return true;
    try {
      await ensureWorkerSession(run);
      await workers.resume(
        workerRun,
        `Continue this task from the checkpoint you saved.${run.checkpointBranch ? ` Your checkpoint was ${run.checkpointBranch} at ${run.checkpointCommit}.` : ""} ${WORKER_RULES}`,
        `resume-${run.id}-${checkpointedAt.getTime()}`,
      );
    } catch (error) {
      if (!resumedAt && !(error instanceof NotSure)) {
        await changeRun(
          run,
          ["works"],
          { state: "checkpoint", resumedAt: null },
          { resumedAt: now },
        );
      }
      // Keep both the place and the request ID. A lost acknowledgement can
      // only be retried in this same thread with the same request ID.
      if (!(error instanceof NotSure) && !(error instanceof MachineCordoned))
        throw error;
      return true;
    }
    await changeRun(
      run,
      ["works"],
      {
        resumedAt: null,
        checkpointAskedAt: null,
        checkpointedAt: null,
        checkpointBranch: null,
        checkpointCommit: null,
      },
      { resumedAt: resumedAt ?? now },
    );
    return true;
  }
  if (run.state !== "works" || (!takingCheckpoint && !checkpointAskedAt))
    return false;
  // The machine inventory also knows about waits that are absent from a
  // message read. Only its observer sends a manual drain request.
  if (!observed && drains.manual.has(environment) && !checkpointedAt)
    return true;
  const current = observed?.current ?? (await workers.look(workerRun));
  if (
    checkpointedAt &&
    (current.state === "done" || current.state === "stopped")
  ) {
    if (run.afterCheckpoint) {
      await finishKilledRun(run, run.afterCheckpoint, async () => {
        await putBack(userId, run.issueId);
      });
      return true;
    }
    await changeRun(
      run,
      ["works"],
      { state: "checkpoint" },
      { checkpointedAt, resumedAt: null },
    );
  } else if (
    current.state === "works" &&
    !current.waitsInBackground &&
    !checkpointAskedAt &&
    workers.steer
  ) {
    const asked = await changeRun(
      run,
      ["works"],
      { checkpointAskedAt: now },
      {
        checkpointAskedAt: null,
        runPausedAt: run.runPausedAt,
      },
    );
    if (asked) {
      try {
        await ensureWorkerSession(run);
        await workers.steer(
          workerRun,
          [
            (run.runPausedAt
              ? "This run is pausing. "
              : "This machine is draining. ") +
              "Save your work immediately. Commit your changes on your own branch and push it. Never push to the default branch.",
            "Include progress and next steps in the private report. The queue will note the verified commit on the issue.",
            `Report the checkpoint: agent-tools tasks report --run ${run.id} --is checkpoint --words 'progress and next step' --branch YOUR_BRANCH --commit PUSHED_COMMIT --confirm`,
            "A reader with no changed files may omit the branch and commit. After the checkpoint is accepted, end this turn. Do not continue or start more work.",
          ].join("\n\n"),
          `checkpoint-${run.id}-${now.getTime()}`,
          observed ? whileDraining(observed.drain) : undefined,
        );
      } catch (error) {
        if (error instanceof NotSure) return true;
        await changeRun(
          run,
          ["works"],
          { checkpointAskedAt: null },
          { checkpointAskedAt: now },
        );
        throw error;
      }
    }
  }
  // An interrupted or missing worker without an acknowledged checkpoint
  // stays pinned for inspection. A drain never force-stops or retries it.
  return true;
}
