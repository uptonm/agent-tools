import { MachineCordoned, NotSure } from "@agent-tools/internal";
import { listCordons, resumeInPlace } from "../db/cordons";
import { destinationOf, powerStates } from "../db/fleet";
import { changeRun, type Run } from "../db/queue";
import { workersOf } from "../workers";
import { isHeld } from "./runs";
import { WORKER_RULES } from "./text";

export async function drainsOf(userId: string) {
  const [manual, power] = await Promise.all([
    listCordons(userId),
    powerStates(userId),
  ]);
  return new Set([
    ...manual
      .filter(({ drainAt }) => drainAt)
      .map(({ environment }) => environment),
    ...power
      .filter(({ state }) => state === "draining")
      .map(({ environment }) => environment),
  ]);
}

/** A saved checkpoint holds the original thread and worktree until it can resume. */
export async function lookAtCheckpoint(
  run: Run,
  drains: ReadonlySet<string>,
  now: Date,
  resumeAllowed: boolean,
): Promise<boolean> {
  const { userId, workerRun, checkpointedAt, checkpointAskedAt, resumedAt } =
    run;
  if (!workerRun) return false;
  const takingCheckpoint = drains.has(destinationOf(run, ""));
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
      await workers.resume(
        workerRun,
        `The machine is available again. Continue this task from the checkpoint you saved.${run.checkpointBranch ? ` Your checkpoint was ${run.checkpointBranch} at ${run.checkpointCommit}.` : ""} ${WORKER_RULES}`,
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
  const current = await workers.look(workerRun);
  if (
    checkpointedAt &&
    (current.state === "done" || current.state === "stopped")
  ) {
    await changeRun(
      run,
      ["works"],
      { state: "checkpoint" },
      { checkpointedAt, resumedAt: null },
    );
  } else if (
    current.state === "works" &&
    !current.waitsInBackground &&
    !current.isWatching &&
    !checkpointAskedAt &&
    workers.steer
  ) {
    const asked = await changeRun(
      run,
      ["works"],
      { checkpointAskedAt: now },
      {
        checkpointAskedAt: null,
      },
    );
    if (asked) {
      try {
        await workers.steer(
          workerRun,
          [
            "This machine is draining. Save your work immediately. Commit your changes on your own branch and push it. Never push to the default branch.",
            "Record what is done, what remains, and the pushed branch and commit on the issue if authorized.",
            `Report the checkpoint: agent-tools tasks report --run ${run.id} --is checkpoint --words 'progress and next step' --branch YOUR_BRANCH --commit PUSHED_COMMIT --confirm`,
            "A reader with no changed files may omit the branch and commit. After the checkpoint is accepted, end this turn. Do not continue or start more work.",
          ].join("\n\n"),
          `checkpoint-${run.id}-${now.getTime()}`,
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
