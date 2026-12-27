import { createHash } from "node:crypto";
import { NotSure } from "@agent-tools/internal";
import { whileDraining } from "../db/cordons";
import { type Drain, type DrainThread, saveProgress } from "../db/drains";
import { destinationOf } from "../db/fleet";
import { listRuns, type Run } from "../db/queue";
import { workersOf } from "../workers";
import { type drainsOf, lookAtCheckpoint } from "./drain";
import { pushedHead, refuseOff } from "./github";

type Drains = Awaited<ReturnType<typeof drainsOf>>;
type Workers = ReturnType<typeof workersOf>;
type Thread = Awaited<ReturnType<Workers["inventory"]>>[number];

function requestFor(drain: Drain, thread: Thread) {
  return createHash("sha256")
    .update(JSON.stringify([drain.id, thread.id, thread.turn]))
    .digest("hex");
}

/** Non-queue threads have no run to report against. Bind the receipt to
 * the steered turn, then verify the branch in the thread's own project. */
async function verify(
  drain: Drain,
  thread: Thread,
  workers: Workers,
  message: string,
): Promise<Pick<DrainThread, "branch" | "commit"> | undefined> {
  const [tag, token, branch, commit, ...extra] = message.trim().split(/\s+/);
  if (
    tag !== "CHECKPOINT" ||
    token !== requestFor(drain, thread) ||
    !branch ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(branch) ||
    !commit ||
    !/^[0-9a-f]{40}$/.test(commit) ||
    extra.length
  )
    return;
  const repo = await workers.repository(drain.environment, thread.project);
  if (!repo) return;
  await refuseOff(drain.userId, repo);
  if ((await pushedHead(drain.userId, repo, branch)) === commit)
    return { branch, commit };
}

async function observeThread(
  drain: Drain,
  drains: Drains,
  workers: Workers,
  thread: Thread,
  run: Run | undefined,
  previous: DrainThread | undefined,
): Promise<DrainThread> {
  const { environment } = drain;
  const { id, turn } = thread;
  const workerRun = `${environment}/${id}`;
  const named = { id, name: run?.task ?? thread.name };
  const problem = (reason: string): DrainThread => ({
    ...named,
    state: "unresolved",
    reason,
    turn: previous?.turn,
  });
  const wait = (reason: string): DrainThread => ({
    ...named,
    state: "waiting",
    reason,
    turn: previous?.turn,
  });
  if (run?.state === "handoff")
    return problem("Waiting for a handoff to settle");
  if (run?.state === "asks") return wait("Waiting for you");
  if (run && !["works", "checkpoint"].includes(run.state))
    return wait("Waiting for review or merge");
  if (thread.waiting && !run?.checkpointedAt) return wait(thread.waiting);
  // A PR watch survives waking up to fix a check. It doesn't make a live
  // turn idle, or stand in for a checkpoint once we've asked for one.
  const awaitingReceipt = run?.checkpointAskedAt || previous?.turn;
  if (thread.watching && !thread.running && !awaitingReceipt)
    return wait("Waiting for a pull request");
  if (
    previous?.state === "checkpoint" &&
    !thread.running &&
    previous.turn === turn
  )
    return previous;
  if (thread.readOnly && thread.running)
    return problem("Read-only helper. Check its parent thread.");
  try {
    const current = await workers.look(workerRun);
    if (current.state === "asks") return wait("Waiting for you");
    if (!run?.checkpointedAt) {
      if (current.isWatching && current.state !== "works" && !awaitingReceipt)
        return wait("Waiting for a pull request");
      if (current.waitsInBackground) return wait("Waiting for background work");
    }
    const stopped = current.state === "done" || current.state === "stopped";
    if (run) {
      if (run.resumedAt) return problem("Resume has not been confirmed");
      if (!thread.running && current.state === "works")
        return problem("Worker has no confirmed live turn");
      if (run.state === "works")
        await lookAtCheckpoint(run, drains, new Date(), false, {
          drain,
          current,
        });
      if (stopped && run.checkpointedAt)
        return {
          ...named,
          state: "checkpoint",
          turn: turn ?? undefined,
          reason: "Saved and stopped",
          branch: run.checkpointBranch ?? undefined,
          commit: run.checkpointCommit ?? undefined,
        };
      if (run.state === "checkpoint")
        return problem("Checkpointed thread is no longer stopped");
      if (current.state !== "works")
        return problem("No confirmed checkpoint before the worker stopped");
      return {
        ...named,
        state: "running",
        reason: run.checkpointedAt
          ? "Checkpoint saved, still running"
          : "Waiting for a pushed checkpoint",
      };
    }
    if (!turn || current.turn !== turn)
      return problem("Could not confirm the active turn");
    if (current.state === "done" && previous) {
      const receipt = await verify(
        drain,
        thread,
        workers,
        current.messages?.at(-1) ?? "",
      );
      if (receipt)
        return {
          ...named,
          state: "checkpoint",
          turn,
          reason: "Saved and stopped",
          ...receipt,
        };
      return problem("No verified pushed branch and commit");
    }
    if (current.state !== "works" || !thread.running)
      return problem("Stopped without a confirmed checkpoint");
    if (previous?.turn !== turn) {
      const steer = workers.steer;
      if (!steer) return problem("Cannot steer this thread");
      const token = requestFor(drain, thread);
      await steer(
        workerRun,
        [
          "This machine is draining. Save your work now. Commit on your own branch and push it. Never push to the default branch or force-push.",
          "Note your progress, next step, branch and commit on your issue if authorized. Coordinate any read-only helpers. Stop after the checkpoint. If you cannot save, explain why and stop.",
          `For a successful push, send only this final message with the branch and full commit ID substituted: CHECKPOINT ${token} YOUR_BRANCH PUSHED_COMMIT`,
        ].join("\n\n"),
        token,
        whileDraining(drain),
      );
    }
    return {
      ...named,
      turn,
      state: "running",
      reason: "Waiting for a pushed checkpoint",
    };
  } catch (error) {
    if (error instanceof NotSure)
      return {
        ...problem("Checkpoint request delivery uncertain"),
        turn: turn ?? undefined,
      };
    return problem("Could not read, steer or verify this thread");
  }
}

/** Work on one destination only. A lost machine or missing thread never counts as zero. */
export async function observeDrain(drain: Drain, drains: Drains) {
  const { userId, environment, report } = drain;
  const workers = workersOf(userId);
  const inventory = await workers.inventory(environment).catch(() => undefined);
  const runs = (await listRuns(userId, new Date())).filter(
    (run) => destinationOf(run, "") === environment,
  );
  const known = new Map(
    runs.map((run) => [run.workerRun?.slice(environment.length + 1), run]),
  );
  const previous = new Map(
    report?.threads.map((thread) => [thread.id, thread]),
  );
  const monitors = new Set(report?.monitors);
  const active = (inventory ?? []).filter((thread) => {
    const run = known.get(thread.id);
    for (const monitor of thread.monitors)
      monitors.add(`${run?.task ?? thread.name} · ${monitor}`);
    const before = previous.get(thread.id);
    return (
      run ||
      thread.running ||
      thread.watching ||
      thread.waiting ||
      (before && (before.state !== "waiting" || before.turn))
    );
  });
  // Remember new turns before sending anything. If the observer disappears
  // after a steer, a later scan must still check the stopped thread's receipt.
  const discovered = active.filter(
    (thread) => !previous.has(thread.id) && thread.running && !thread.waiting,
  );
  if (discovered.length) {
    const saved = await saveProgress(drain, {
      unavailable: true,
      monitors: [...monitors],
      threads: [
        ...previous.values(),
        ...discovered.map((thread) => ({
          id: thread.id,
          name: known.get(thread.id)?.task ?? thread.name,
          state: "running" as const,
          reason: "Checking the current turn",
        })),
      ],
    });
    if (!saved) return;
    drain = saved;
  }
  const threads = await Promise.all(
    active.map((thread) =>
      observeThread(
        drain,
        drains,
        workers,
        thread,
        known.get(thread.id),
        previous.get(thread.id),
      ),
    ),
  );
  const seen = new Set(threads.map((thread) => thread.id));
  for (const run of runs) {
    const id = run.workerRun?.slice(environment.length + 1) ?? run.id;
    if (seen.has(id)) continue;
    if (!run.workerRun && (run.state !== "waits" || run.pendingLaunches === 0))
      continue;
    if (run.state === "checkpoint") {
      threads.push({
        id,
        name: run.task,
        state: "checkpoint",
        reason: "Saved and stopped",
        branch: run.checkpointBranch ?? undefined,
        commit: run.checkpointCommit ?? undefined,
      });
    } else if (
      run.state === "works" ||
      run.state === "waits" ||
      run.state === "handoff"
    ) {
      threads.push({
        id,
        name: run.task,
        state: "unresolved",
        reason: run.workerRun
          ? "Worker missing from inventory"
          : "Launch not yet confirmed",
      });
    } else
      threads.push({
        id,
        name: run.task,
        state: "waiting",
        reason:
          run.state === "asks"
            ? "Waiting for you"
            : "Waiting for review or merge",
      });
    seen.add(id);
  }
  for (const saved of previous.values()) {
    if (
      seen.has(saved.id) ||
      saved.state === "waiting" ||
      runs.some((run) => run.id === saved.id && run.workerRun)
    )
      continue;
    threads.push(
      saved.state === "checkpoint"
        ? saved
        : {
            ...saved,
            state: "unresolved",
            reason: "Thread missing from inventory",
          },
    );
  }
  return saveProgress(drain, {
    threads,
    monitors: [...monitors],
    unavailable: !inventory,
    observedAt: new Date().toISOString(),
  });
}
