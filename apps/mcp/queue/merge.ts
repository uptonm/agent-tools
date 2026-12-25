import { randomUUID } from "node:crypto";
import {
  checksOf,
  hasWorkflows,
  mergeCommit,
  readPull,
  takeBack,
} from "@agent-tools/github";
import { ToolError } from "@agent-tools/internal";
import {
  addRun,
  changeRun,
  modelsOut,
  type NewRun,
  type Run,
  readersOf,
  readSettings,
} from "../db/queue";
import { ask, isUnfinished } from "../decisions/ask";
import { hubOf } from "./github";
import { CLEAR_NO, end, PLAN_PAUSED } from "./runs";
import { textForReader } from "./text";

// From a worker's pull request to the main branch, with no person there. The
// queue merges, and nobody else: exactly the commit that a second reader
// found fine, once GitHub's checks passed on it. Which commit that is, is our
// own note from GitHub, and never anybody's word. While GitHub can't say
// something, these throw, and the run waits.

/** Longer than GitHub takes to list a new commit's checks. */
const SHOWN_MS = 300_000;

type Pull = Awaited<ReturnType<typeof readPull>>;

/** Merged by somebody else is done. Closed is a failed try, and so is one that doesn't go into the main branch. */
async function isOver(run: Run, pull: Pull, now: Date): Promise<boolean> {
  const report = "Its pull request doesn't go into the repo's main branch.";
  if (pull.state === "MERGED") await end(run, "done", now);
  else if (pull.state === "CLOSED") await end(run, "failed", now);
  else if (!pull.isIntoMain) await end(run, "failed", now, { report });
  return pull.state !== "OPEN" || !pull.isIntoMain;
}

/**
 * A run that waits for a reader gets one where it has none: on the next model
 * in the owner's order that isn't the author's, or on the same one when
 * that's the only one. The head as GitHub has it now is the reader's commit.
 * Returns the reader for the look to start, like any run.
 */
export async function lookAtRead(
  run: Run,
  now: Date,
): Promise<NewRun | undefined> {
  const { userId, pullRequest } = run;
  if (!pullRequest) return undefined;
  const hub = await hubOf(userId, pullRequest);
  const pull = await readPull(hub.client, hub);
  if (await isOver(run, pull, now)) return undefined;
  const readers = await readersOf(run);
  if (readers.some(({ endedAt }) => endedAt === null)) return undefined;
  const { models, projects } = await readSettings(userId);
  const out = await modelsOut(userId, now);
  const free = models.filter((id) => !out.has(id));
  const model = free.find((id) => id !== run.model) ?? free[0];
  const repo = projects.find(({ id }) => id === run.plan)?.repo;
  if (model === undefined || repo === undefined) return undefined;
  const id = randomUUID();
  const reader = {
    ...{ id, issueId: run.issueId, task: run.task, plan: run.plan, model },
    ...{ attempt: readers.length + 1, version: run.version, startedAt: now },
    ...{ reads: run.id, commit: pull.head, pullRequest },
    text: textForReader(run, repo, id, pull.head),
  };
  return (await addRun(userId, reader)) ? reader : undefined;
}

/** A reader found its commit fine. The queue merges that one once its checks passed, and no other. */
export async function lookAtMerge(run: Run, now: Date): Promise<void> {
  const { userId, pullRequest: url, commit } = run;
  if (!url || !commit) return;
  const { client, repo, number } = await hubOf(userId, url);
  const pull = await readPull(client, { repo, number });
  const watch = (merged: string) =>
    changeRun(run, ["merging"], {
      state: "merged",
      commit: merged,
      heardAt: now,
    });
  // Our own merge, whose answer got lost: it has the commit that was read.
  if (pull.state === "MERGED" && pull.head === commit && pull.mergeCommit) {
    await watch(pull.mergeCommit);
  } else if (await isOver(run, pull, now)) {
    return;
  } else if (pull.head !== commit) {
    // The head has moved, so that "fine" doesn't count. A new reader starts.
    await changeRun(run, ["merging"], { state: "read", commit: null });
  }
  if (pull.state !== "OPEN" || pull.head !== commit) return;
  const { verdict } = await checksOf(client, repo, commit);
  // No checks yet isn't a repo without checks: only there, the reader's word is enough.
  const hasNone = verdict === "none" && !(await hasWorkflows(client, repo));
  if (verdict === "failed") {
    await end(run, "failed", now, {
      report: "Its pull request's checks failed.",
    });
  }
  if (verdict !== "passed" && !hasNone) return;
  try {
    const changing = await hubOf(userId, url, true);
    const merged = await mergeCommit(changing.client, changing, commit);
    if (hasNone) await end(run, "done", now);
    else await watch(merged);
  } catch (error) {
    // GitHub's clear no is a failed try. After anything else, the next look sees what became of it.
    const isClear = error instanceof ToolError && CLEAR_NO.includes(error.code);
    if (!isClear) throw error;
    await end(run, "failed", now, { report: error.message });
  }
}

/**
 * Merged by the queue, and the main branch's checks say whether the task is
 * done. When they failed, the plan pauses until the owner says to go on. The
 * merge is only taken back when it alone can have broken them: they passed on
 * the commit before. Only a revert makes it a failed try.
 */
export async function lookAtMain(run: Run, now: Date): Promise<void> {
  const { userId, pullRequest: url, commit } = run;
  if (!url || !commit) return;
  const { client, repo } = await hubOf(userId, url);
  const { verdict, parent } = await checksOf(client, repo, commit);
  if (verdict === "passed") await end(run, "done", now);
  if (verdict === "passed" || verdict === "running") return;
  const before = parent
    ? (await checksOf(client, repo, parent)).verdict
    : "none";
  if (verdict === "none") {
    // The main branch has no checks: the commit before has none either, and these had their time to show.
    const since = now.getTime() - (run.heardAt ?? now).getTime();
    if (before === "none" && since >= SHOWN_MS) await end(run, "done", now);
    return;
  }
  const changing = await hubOf(userId, url, true);
  const stops =
    before === "passed"
      ? await takeBack(changing.client, changing, commit)
      : "red before";
  if (!stops) return;
  await end(run, stops === "taken back" ? "failed" : "done", now, { stops });
  await askToGoOn(run);
}

/** One request in Approvals for each merge that keeps its plan paused, also while an answer to it is carried out. */
export async function askToGoOn({ userId, id, task }: Run): Promise<void> {
  if (await isUnfinished(userId, PLAN_PAUSED, id)) return;
  const text =
    "The main branch's checks failed after its merge. Its plan is paused.";
  const notice = { title: `Task: ${task}`, text };
  await ask(userId, { kind: PLAN_PAUSED, about: id, notice });
}
