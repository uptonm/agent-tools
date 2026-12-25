import { randomUUID } from "node:crypto";
import type { Job } from "../clock/job";
import { readPause } from "../db/pause";
import {
  type Approved,
  addRun,
  approvals,
  changeRun,
  endedRuns,
  listRuns,
  modelsOut,
  ownersToLookAt,
  type Picked,
  placeOf,
  type Run,
  readSettings,
  removeRun,
  saveSettings,
  takeBack,
} from "../db/queue";
import { ask, isUnfinished } from "../decisions/ask";
import { notify } from "../notify/notify";
import { codeOf } from "../server/trace";
import { workersOf } from "../workers";
import { pullRequestNow } from "./github";
import { listIssues, type PlanIssue, start } from "./linear";
import { end, FAILED_TWICE, MOST_TRIES, needsOwner, TASKS } from "./runs";
import { couldStart, isBlocked, stamp, textFor, versionOf } from "./text";

const HOUR_MS = 3_600_000;

// The queue gives out the work: it looks how each run is doing, and starts
// the next task where a worker's place is free. It looks whenever a worker
// reports or the owner answers, and every 15 minutes as the net.

/** Pause and the number of workers, asked right before each start: whatever runs the workers knows neither. */
async function mayStart(run: Pick<Run, "userId" | "id">): Promise<boolean> {
  if (await readPause(run.userId)) return false;
  return (await placeOf(run)) <= (await readSettings(run.userId)).workers;
}

/**
 * Starts the worker of a run that has none yet. After an answer that got
 * lost, the next look sends the same again: it's the same request, so never a
 * second worker. The text is the one in our own row, and nobody else's.
 */
async function send(
  run: Pick<Run, "userId" | "id" | "text" | "model">,
  repo: string | undefined,
  now: Date,
): Promise<void> {
  if (repo === undefined || !(await mayStart(run))) return;
  const { userId, id: requestId, text, model } = run;
  const workerRun = await workersOf(userId).start({
    ...{ requestId, text, model, repo },
  });
  await changeRun(run, ["waits"], { state: "works", workerRun, heardAt: now });
}

/** Silence only tells the owner, once, and so does a worker that asks where it runs. Nothing gets stopped. */
async function hear(run: Run, words: string, asks: boolean, now: Date) {
  const lastWords = stamp(asks, words);
  const isNew = lastWords !== run.lastWords;
  const isQuiet =
    run.toldAt === null &&
    now.getTime() - (run.heardAt ?? now).getTime() >= HOUR_MS;
  const tells = asks ? isNew : !isNew && isQuiet;
  if (isNew) {
    const toldAt = tells ? now : null;
    await changeRun(run, ["works"], { lastWords, heardAt: now, toldAt });
  } else if (tells) {
    await changeRun(run, ["works"], { toldAt: now });
  }
  if (!tells) return;
  notify(run.userId, async () => ({
    title: `Task: ${run.task}`,
    text: asks
      ? "Its worker asks you something where it runs."
      : "Its worker has been quiet for an hour.",
    path: TASKS,
  }));
}

/** The run's ID there is the one in our row. What the worker wrote last is never the owner's word. */
async function lookAtWorker(run: Run, now: Date): Promise<void> {
  if (!run.workerRun) return;
  const { userId, issueId } = run;
  const { state, lastMessage, backAt } = await workersOf(userId).look(
    run.workerRun,
  );
  if (state === "works" || state === "asks") {
    await hear(run, lastMessage ?? "", state === "asks", now);
  } else if (state === "done") {
    // It ended by itself and reported nothing, or what it asked there ran out.
    await needsOwner(run, lastMessage ?? "");
  } else if (state === "failed") {
    await end(run, "failed", now, {
      ...(lastMessage && { report: lastMessage }),
    });
  } else if (state === "out-of-usage") {
    // The next model in the owner's order takes the task over.
    const modelBackAt = backAt ?? new Date(now.getTime() + HOUR_MS);
    await end(run, "stopped", now, { modelBackAt });
  } else {
    // Somebody stopped it, and only the owner starts it again.
    await takeBack(userId, issueId);
    await end(run, "stopped", now);
  }
}

/** Done means merged. Closed without a merge is a failed try. While GitHub can't say, it waits. */
async function lookAtMerge(run: Run, now: Date): Promise<void> {
  if (!run.pullRequest) return;
  const state = await pullRequestNow(run.userId, run.pullRequest);
  if (state === "merged") {
    await end(run, "done", now);
  } else if (state === "closed") {
    await end(run, "failed", now);
  }
}

/**
 * Takes one task. False when it didn't: it failed twice and is the owner's
 * now, it has a run, or somebody changed it in Linear meanwhile.
 */
async function begin(
  userId: string,
  issue: PlanIssue,
  yes: Approved,
  picked: Picked,
  model: string,
  now: Date,
): Promise<boolean> {
  const before = await endedRuns(userId, issue.id);
  const failed = before.filter(
    ({ state, endedAt }) =>
      state === "failed" && endedAt !== null && endedAt > yes.approvedAt,
  );
  if (failed.length >= MOST_TRIES) {
    if (!(await isUnfinished(userId, FAILED_TWICE, issue.id))) {
      await ask(userId, {
        ...{ kind: FAILED_TWICE, about: issue.id },
        notice: {
          title: `Task: ${issue.identifier}`,
          text: "It was tried twice and isn't done.",
        },
      });
    }
    return false;
  }
  const id = randomUUID();
  const left = before.find(
    ({ pullRequest, report, question }) => pullRequest || report || question,
  );
  const run = {
    ...{ userId, id, issueId: issue.id, task: issue.identifier },
    ...{ plan: picked.id, attempt: failed.length + 1, model },
    // The very text that the owner's yes was just compared with.
    text: textFor(issue, picked, id, left),
    version: yes.version,
  };
  // The run is saved before anything starts, and Linear says no to a second taker.
  if (!(await addRun(userId, run))) return false;
  if (!(await start(userId, issue.id))) {
    await removeRun(run);
    return false;
  }
  await changeRun(run, ["waits"], { startedAt: now });
  await send(run, picked.repo, now).catch(() => {
    // It has its place, and the next look sends it again.
  });
  return true;
}

/** Starts what's ready where a place is free, in Linear's order. Then says once when a place stays free. */
async function fill(userId: string, now: Date): Promise<void> {
  const { workers, models, projects, toldLowAt } = await readSettings(userId);
  if (projects.length === 0) return;
  const day = new Date(now.getTime() - 24 * HOUR_MS);
  const runs = await listRuns(userId, day);
  const open = runs.filter(({ endedAt }) => endedAt === null);
  const busy = new Set(open.map(({ issueId }) => issueId));
  const yeses = await approvals(userId);
  const issues = await listIssues(
    userId,
    projects.map(({ id }) => id),
  );
  // The owner's yes stands for the text that the issue has now, and this read is the one that a worker gets.
  let line = issues.filter(
    (issue) =>
      couldStart(issue) &&
      !busy.has(issue.id) &&
      yeses.get(issue.id)?.version === versionOf(issue),
  );
  const out = await modelsOut(userId, now);
  const model = models.find((id) => !out.has(id));
  let free =
    workers -
    open.filter(({ state }) => state === "waits" || state === "works").length;
  if (model !== undefined && !(await readPause(userId))) {
    for (const issue of line.filter((issue) => !isBlocked(issue))) {
      if (free <= 0) break;
      const yes = yeses.get(issue.id);
      const picked = projects.find(({ id }) => id === issue.plan);
      if (!yes || !picked) continue;
      if (await begin(userId, issue, yes, picked, model, now)) {
        free--;
        line = line.filter(({ id }) => id !== issue.id);
      }
    }
  }
  // "The queue runs low": a place is free and nothing can start. Said once, until it has been filled again.
  const isLow = free > 0 && line.every(isBlocked);
  if (!isLow && toldLowAt) await saveSettings(userId, { toldLowAt: null });
  if (isLow && !toldLowAt && runs.length > 0) {
    await saveSettings(userId, { toldLowAt: now });
    notify(userId, async () => ({
      title: "Tasks",
      text: "The queue runs low.",
      path: TASKS,
    }));
  }
}

/** One look for one owner. What goes wrong with one run doesn't stop the others. */
export async function look(userId: string, now: Date): Promise<void> {
  const { projects } = await readSettings(userId);
  for (const run of await listRuns(userId, now)) {
    try {
      if (run.state === "works") await lookAtWorker(run, now);
      if (run.state === "merging") await lookAtMerge(run, now);
      if (run.state === "waits") {
        const repo = projects.find(({ id }) => id === run.plan)?.repo;
        await send(run, repo, now);
      }
    } catch (error) {
      console.error(`The queue couldn't look at a run: ${codeOf(error)}`);
    }
  }
  await fill(userId, now);
}

/** The same, for who only wants the next one to start: a report or an answer was saved, whatever this does. */
export async function lookSoon(userId: string): Promise<void> {
  try {
    await look(userId, new Date());
  } catch (error) {
    console.error(`The queue couldn't look: ${codeOf(error)}`);
  }
}

/** The net, every 15 minutes for as long as an owner has a yes to a task that isn't done, or a run that isn't over. */
export const queueJob: Job = {
  name: "queue",
  due: async (now) => ((await ownersToLookAt()).length > 0 ? now : null),
  async run(now) {
    for (const userId of await ownersToLookAt()) {
      try {
        await look(userId, now);
      } catch (error) {
        console.error(`The queue couldn't look: ${codeOf(error)}`);
      }
    }
  },
};
