import {
  changedPaths,
  checksOf,
  hasWorkflows,
  includesMerge,
  readPull,
  revertPull,
  runFailedAgain,
} from "@agent-tools/github";
import { MachineCordoned, NotSure, ToolError } from "@agent-tools/internal";
import { resumeInPlace } from "../db/cordons";
import { readPause } from "../db/pause";
import {
  approvals,
  changeApprovedRun,
  changeRun,
  type Run,
  recordConflict,
  runIsApproved,
  type Stops,
  takeBack,
  workerTasks,
} from "../db/queue";
import { ask, isUnfinished } from "../decisions/ask";
import { appSetting } from "../server/settings";
import { hubOf, repoOf, reposOff } from "./github";
import {
  CLEAR_NO,
  end,
  isHeld,
  LOOK_MS,
  MERGE_YOURSELF,
  ownersMerge,
  PLAN_PAUSED,
  writeWorker,
} from "./runs";
import { WORKER_RULES } from "./text";

/** A main branch that shows no checks this long after a merge has none for that change. */
const NO_CHECKS_MS = 1_800_000;

/**
 * The queue's own title for what it puts on the main branch: the task as the
 * owner approved it, which is the first line of its worker's text, and the
 * pull request's number. The pull request's own title and text are its
 * author's words, and could switch the checks off.
 */
const titleOf = ({ text }: Pick<Run, "text">, number: number) =>
  `${text.split("\n")[0]} (#${number})`;

type Pull = Awaited<ReturnType<typeof readPull>>;

/** Changes to checks and deploys require the owner's own merge. */
const decidesChecks = (path: string) =>
  path.toLowerCase().split("/").includes(".github");

async function askToMerge({ userId, id, task, addedBy }: Run) {
  if (await isUnfinished(userId, MERGE_YOURSELF, id)) return;
  const text = addedBy
    ? "A worker added this task. Only you can merge its pull request."
    : "Its pull request changes the repo's checks or its deploy, or GitHub can't show every file it changes. Only you can merge it.";
  const notice = { title: `Task: ${task}`, text };
  await ask(userId, { kind: MERGE_YOURSELF, about: id, notice });
}

/** The worker reports an open PR to check who merges it. This only reads GitHub. */
export async function checkWorkerPull(
  run: Run,
  url: string,
  words: string,
  { client, repo }: Awaited<ReturnType<typeof hubOf>>,
  pull: Pull,
): Promise<string | undefined> {
  if (await isHeld(run.userId, run.plan))
    return "The queue or this plan is paused. Wait for the owner before merging.";
  if (pull.mergeable === "CONFLICTING") {
    await recordConflict(run);
    return "Merge the main branch into your own branch, resolve the conflicts, push, and run the checks again. Then report the pull request again.";
  }
  if (pull.mergeable === "UNKNOWN")
    return "GitHub is still checking whether this pull request can merge. Report it again once GitHub has an answer.";
  const { verdict } = await checksOf(client, repo, pull.head);
  if (verdict === "failed")
    return "The pull request's checks failed. Fix them, push, and report again after the checks pass.";
  if (
    verdict === "running" ||
    (verdict === "none" && (await hasWorkflows(client, repo)))
  )
    return "Wait for the pull request's required checks to pass, then report it again.";

  const addedBy =
    run.addedBy ??
    (await approvals(run.userId, [run.issueId])).get(run.issueId)
      ?.addedByRunId ??
    (await workerTasks(run.userId, [run.issueId])).get(run.issueId) ??
    null;
  const paths = addedBy
    ? undefined
    : await changedPaths(client, repo, pull.mainHead, pull.head);
  // Approval, Pause and repo access can change while GitHub is answering.
  const address = repoOf(url);
  if (!address || (await reposOff(run.userId))(address))
    return "The owner switched off this repo. Wait until it is on before merging.";
  if (await isHeld(run.userId, run.plan))
    return "The queue or this plan is paused. Wait for the owner before merging.";
  const ownerMerges = !paths || paths.some(decidesChecks);
  const next = { commit: pull.head, addedBy, pullRequest: url, report: words };
  const ownerWait = {
    state: "merging",
    lastWords: ownersMerge({ ...run, ...next }),
    heardAt: new Date(),
    toldAt: null,
  } as const;
  const change = ownerMerges ? { ...next, ...ownerWait } : next;
  if (
    !(await changeApprovedRun(run, ["works"], change, {
      lastWords: run.lastWords,
    }))
  )
    return;
  if (ownerMerges) {
    await askToMerge({ ...run, ...next, ...ownerWait });
    return "The owner must merge this pull request. Its link is in Approvals. Stop here.";
  }
  return `You can merge your own pull request at commit ${pull.head}. Use a merge commit. If the head or the main branch moves, check again before merging. Report it again once merged and verify the deploy.`;
}

/** The queue watches only. An open legacy PR goes back to its builder. */
export async function lookAtPull(run: Run, now: Date): Promise<void> {
  const { userId, pullRequest: url } = run;
  if (!url) return;
  const hub = await hubOf(userId, url);
  const pull = await readPull(hub.client, hub);
  if (
    pull.state === "MERGED" &&
    pull.mergeCommit &&
    pull.isIntoMain &&
    !pull.isFromFork
  ) {
    await watch(run, pull.mergeCommit, now);
    return;
  }
  if (!(await runIsApproved(run))) {
    await end(run, "stopped", now);
    return;
  }
  if (pull.state === "CLOSED" || !pull.isIntoMain || pull.isFromFork) {
    await end(run, "failed", now);
    return;
  }
  if (await isHeld(userId, run.plan)) return;
  if (run.state === "merging" && run.lastWords === ownersMerge(run)) {
    if (run.commit !== pull.head) {
      const updated = { ...run, commit: pull.head };
      const lastWords = ownersMerge(updated);
      if (
        !(await changeApprovedRun(run, ["merging"], {
          commit: pull.head,
          lastWords,
        }))
      )
        return;
      await askToMerge(updated);
    } else {
      await askToMerge(run);
    }
    return;
  }
  // Runs that reported under the earlier workflow still have their builder.
  const works = {
    state: "works",
    workerTurn: null,
    heardAt: now,
    toldAt: null,
    lastWords: null,
  } as const;
  if (!run.workerRun) {
    await end(run, "failed", now, {
      report: "The builder is gone. Go on from its pull request.",
    });
    return;
  }
  if (!(await resumeInPlace(run, works))) return;
  try {
    await writeWorker(
      run,
      `Your pull request ${url} is back with you. Report it again when its checks pass.\n\n${WORKER_RULES}`,
    );
  } catch (error) {
    if (error instanceof MachineCordoned) {
      const { state, lastWords, workerTurn, heardAt, toldAt } = run;
      await changeRun(
        run,
        ["works"],
        { state, lastWords, workerTurn, heardAt, toldAt },
        works,
      );
      return;
    }
    if (error instanceof ToolError && CLEAR_NO.includes(error.code)) {
      await end({ ...run, ...works }, "failed", now, {
        report: "The builder is gone. Go on from its pull request.",
      });
    } else if (!(error instanceof NotSure)) {
      await changeRun(
        run,
        ["works"],
        { state: run.state, lastWords: run.lastWords },
        { lastWords: null },
      );
      throw error;
    }
  }
}

/** After a merge, the main branch's checks say whether the task is done. */
const watch = (run: Run, merged: string, now: Date) =>
  changeRun(run, [run.state], {
    ...{ state: "merged", commit: merged },
    ...{ heardAt: now, toldAt: null },
  });

/**
 * A merge that a look noted and never said the end of. GitHub says what
 * became of it: merged at that commit, it goes on like any merge. Still open
 * once no look can be at it any more, it waits for its merge again.
 */
export async function lookAtLanding(run: Run, now: Date): Promise<void> {
  const { userId, pullRequest: url, commit } = run;
  if (!url || !commit) return;
  const { client, repo, number } = await hubOf(userId, url);
  const pull = await readPull(client, { repo, number });
  if (pull.state === "MERGED" && pull.head === commit && pull.mergeCommit) {
    await watch(run, pull.mergeCommit, now);
    return;
  }
  if (pull.state === "CLOSED") {
    await end(run, "failed", now);
    return;
  }
  const since = now.getTime() - (run.heardAt ?? now).getTime();
  if (since > LOOK_MS) await changeRun(run, ["landing"], { state: "merging" });
}

/**
 * What became of a merge after which the main branch's checks failed. Our own
 * row has it before Linear hears anything, so a look that breaks off here goes
 * on from that note. The plan pauses until the owner says to go on. Only a
 * revert makes it a failed try. When nobody knows whether it was taken back,
 * nothing is completed, and the task waits for a new yes.
 */
async function stopPlan(run: Run, stops: Stops, now: Date): Promise<void> {
  const { userId, issueId } = run;
  await changeRun(run, [run.state], { stops });
  if (stops === "not known") await takeBack(userId, issueId);
  const isBack = stops === "taken back";
  const state = isBack ? "failed" : stops === "not known" ? "stopped" : "done";
  await end(run, state, now);
  await askToGoOn(run);
}

/** How far back the queue goes for a commit that has checks. */
const STEPS_BACK = 5;

/**
 * The checks of the nearest commit before a merge that has any, along the
 * first parents. One that was saved on the main branch without checks, such
 * as a spec, says nothing about the ones before it.
 */
async function checksBefore(
  { client, repo }: Awaited<ReturnType<typeof hubOf>>,
  parent: string | undefined,
  train?: string,
) {
  let commit = parent;
  for (let step = 0; step < STEPS_BACK && commit; step++) {
    const before = await checksOf(client, repo, commit, train);
    if (before.verdict !== "none") return before.verdict;
    commit = before.parent;
  }
  return "none";
}

/**
 * After a merge, the main branch's checks say whether the task is
 * done. When they failed, they run again once. The merge is only taken back
 * when it alone can have broken them: they passed on the commit before, and
 * nothing was merged after it. One that touches `.github` is the owner's to
 * take back, as it was theirs to merge. That it's being taken back is noted
 * before GitHub is asked, so one look asks, once. The owner's Pause holds
 * the second run of the checks, and the revert.
 */
export async function lookAtMain(run: Run, now: Date): Promise<void> {
  const { userId, pullRequest: url, commit } = run;
  if (!url || !commit) return;
  if (run.stops) return stopPlan(run, run.stops, now);
  const hub = await hubOf(userId, url);
  const { client, repo, number } = hub;
  // A delayed or failed train must never trigger an automatic code revert.
  const train =
    repoOf(url) === "github.com/uptonm/agent-tools"
      ? "Production train"
      : undefined;
  const { verdict, parent } = await checksOf(client, repo, commit, train);
  const since = now.getTime() - (run.heardAt ?? now).getTime();
  // With none after half an hour, the main branch has none for this change.
  if (verdict === "running" || (verdict === "none" && since < NO_CHECKS_MS)) {
    return;
  }
  if (verdict !== "failed") {
    if (train) {
      const live = appSetting("TRAIN_SHA");
      if (!live || !(await includesMerge(client, repo, commit, live))) return;
    }
    return end(run, "done", now);
  }
  const before = await checksBefore(hub, parent, train);
  if (before === "running") return;
  if (before !== "passed") return stopPlan(run, "red before", now);
  if (await readPause(userId)) return;
  const changing = await hubOf(userId, url, true);
  const again = await runFailedAgain(changing.client, repo, commit, train);
  if (again === "again") return;
  if (again === "none") return stopPlan(run, "not run again", now);
  const pull = await readPull(client, { repo, number });
  if (pull.mainHead !== commit) return stopPlan(run, "merged after", now);
  // A revert of what decides over the checks would put such a change on the
  // main branch too. The list is the one of the commit that was merged,
  // against the main branch as it was before.
  const paths = parent
    ? await changedPaths(client, repo, parent, pull.head)
    : undefined;
  if (!paths || paths.some(decidesChecks)) {
    return stopPlan(run, "only yours", now);
  }
  // Pause once more, right before the revert.
  if (await readPause(userId)) return;
  const noted = { state: "reverting", heardAt: new Date() } as const;
  if (!(await changeRun(run, ["merged"], noted))) return;
  const title = `Revert ${titleOf(run, number)}`;
  const stops = await revertPull(
    changing.client,
    { repo, number },
    pull.id,
    title,
  ).then(
    () => "taken back" as const,
    (error) => {
      // Only GitHub's own no says that the main branch is as it was. After anything else, nobody knows.
      const isNo = error instanceof ToolError && error.code !== "upstream";
      if (isNo) return "no revert" as const;
      throw error;
    },
  );
  await stopPlan({ ...run, ...noted }, stops, now);
}

/** A revert that a look began. Once no look can still be at it, nobody knows what became of it, and the owner hears that. */
export async function lookAtRevert(run: Run, now: Date): Promise<void> {
  const since = now.getTime() - (run.heardAt ?? now).getTime();
  if (run.stops) await stopPlan(run, run.stops, now);
  else if (since > LOOK_MS) await stopPlan(run, "not known", now);
}

/** One request in Approvals for each merge that keeps its plan paused, also while an answer to it is carried out. */
export async function askToGoOn({ userId, id, task }: Run): Promise<void> {
  if (await isUnfinished(userId, PLAN_PAUSED, id)) return;
  const text =
    "The main branch's checks failed after its merge. Its plan is paused.";
  const notice = { title: `Task: ${task}`, text };
  await ask(userId, { kind: PLAN_PAUSED, about: id, notice });
}
