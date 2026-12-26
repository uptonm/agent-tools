import { randomUUID } from "node:crypto";
import {
  changedPaths,
  checksOf,
  hasWorkflows,
  mergeCommit,
  RepoIsOff,
  readPull,
  revertPull,
  runFailedAgain,
} from "@agent-tools/github";
import { MachineCordoned, NotSure, ToolError } from "@agent-tools/internal";
import { readPause } from "../db/pause";
import {
  addRun,
  approvals,
  changeApprovedRun,
  changeRun,
  listRuns,
  type NewRun,
  type Run,
  readersOf,
  readSettings,
  runIsApproved,
  type Stops,
  takeBack,
} from "../db/queue";
import { ask, isUnfinished } from "../decisions/ask";
import { notify } from "../notify/notify";
import { workersOf } from "../workers";
import { hubOf, repoOf, reposOff } from "./github";
import {
  pickReader,
  qualified,
  REVIEW_SENT_BACK,
  routingInputs,
  routingOfRun,
  sentBackWrongs,
} from "./routing";
import {
  CLEAR_NO,
  end,
  isHeld,
  LOOK_MS,
  MERGE_YOURSELF,
  MOST_TRIES,
  ownersMerge,
  PLAN_PAUSED,
  putToOwner,
  READ_TWICE,
  retireWaitingReader,
  SETTLING,
  TASKS,
  writeWorker,
} from "./runs";
import { noteOnSpecs } from "./specs";
import {
  FIX_CONFLICT,
  foundByEach,
  NEVER_MAIN,
  readersWords,
  stamp,
  textForReader,
  withWords,
} from "./text";

// From a worker's pull request to the main branch, with no person there. The
// queue merges, and nobody else: exactly the commit that a second reader
// found fine, once GitHub's checks passed on it. Which commit that is, is our
// own note from GitHub, and never anybody's word. While GitHub can't say
// something, these throw, and the run waits.

const HOUR_MS = 3_600_000;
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

/** Merged by somebody else is done. Closed is a failed try, and so is one that doesn't go into the main branch, or that comes from a fork. */
async function isOver(run: Run, pull: Pull, now: Date): Promise<boolean> {
  const isWrong = !pull.isIntoMain || pull.isFromFork;
  const report = pull.isFromFork
    ? "Its pull request comes from a fork, and not from the repo itself."
    : "Its pull request doesn't go into the repo's main branch.";
  if (pull.state === "MERGED") await end(run, "done", now);
  else if (pull.state === "CLOSED") await end(run, "failed", now);
  else if (isWrong) await end(run, "failed", now, { report });
  return pull.state !== "OPEN" || isWrong;
}

/** Gives the same worker more to do. Only the look that changes the run writes to it. */
async function writeBack(
  run: Run,
  text: string,
  report: string,
  now: Date,
  lastWords = run.lastWords,
): Promise<boolean> {
  const { workerRun } = run;
  const next = {
    state: "works",
    heardAt: now,
    toldAt: null,
    lastWords,
  } as const;
  if (!(await changeRun(run, [run.state], next))) return false;
  const works = { ...run, ...next };
  if (!workerRun) {
    await end(works, "failed", now, { report });
    return true;
  }
  try {
    await writeWorker(works, text);
  } catch (error) {
    if (error instanceof MachineCordoned) {
      await changeRun(works, ["works"], {
        state: run.state,
        lastWords: run.lastWords,
        heardAt: run.heardAt,
        toldAt: run.toldAt,
      });
      return false;
    }
    if (error instanceof ToolError && CLEAR_NO.includes(error.code)) {
      await end(works, "failed", now, { report });
    } else if (!(error instanceof NotSure)) {
      // The next look writes it again. If it may have arrived, leave it alone.
      await changeRun(run, ["works"], {
        state: run.state,
        lastWords: run.lastWords,
      });
      throw error;
    }
  }
  return true;
}

const CONFLICT = "Its pull request has a conflict with the main branch.";

async function returnConflict(run: Run, head: string, now: Date) {
  const { userId, plan, pullRequest, lastWords } = run;
  const repo = repoOf(pullRequest);
  if (repo && (await reposOff(userId))(repo)) return;
  if (await isHeld(userId, plan)) return;
  const note = `${stamp("conflict", head)}:`;
  if (lastWords?.startsWith(note)) return fail(run, CONFLICT, now);
  await writeBack(run, FIX_CONFLICT, CONFLICT, now, note);
}

/**
 * Carries out what a reader found: fine, and the queue merges that commit, or
 * what's wrong, which goes to the author, and every second time to the owner.
 * The author's run changes first and only from `read`, so two looks do it
 * once, and then the reader is marked, so it's never done again. Nothing is
 * written while the owner's agents are paused.
 */
async function carryOut(author: Run, reader: Run, now: Date): Promise<void> {
  const { userId, task } = author;
  const words = reader.report ?? "";
  const mark = () => changeRun(reader, [reader.state], { toldAt: now });
  if (reader.state === "done") {
    const merging = { state: "merging", commit: reader.commit } as const;
    const fresh = {
      heardAt: now,
      toldAt: null,
      lastWords: withWords(author) || null,
    };
    await changeRun(author, ["read"], { ...merging, ...fresh });
    await mark();
    return;
  }
  if (await readPause(userId)) return;
  const told = await sentBackWrongs(author);
  const asks = (told.length + 1) % MOST_TRIES === 0;
  const sentBack = { toldAt: now, lastWords: REVIEW_SENT_BACK };
  if (asks) {
    const text = "Two readers found something wrong with its pull request.";
    const notice = { title: `Task: ${task}`, text };
    const both = foundByEach([...told, reader].slice(-MOST_TRIES));
    await putToOwner(
      author,
      ["read"],
      READ_TWICE,
      both,
      notice,
      async (transaction) => {
        await changeRun(
          reader,
          [reader.state],
          sentBack,
          undefined,
          transaction,
        );
      },
    );
    return;
  }
  const text = `A second reader read your pull request and found something wrong. Put it right on the same branch, and report again. ${NEVER_MAIN} ${readersWords(words)}`;
  if (!(await writeBack(author, text, words, now))) return;
  await changeRun(reader, [reader.state], sentBack);
}

type ReaderToStart = NewRun &
  Pick<Run, "startedAt" | "toldAt"> &
  Partial<Pick<Run, "startEnvironment" | "pendingLaunches">>;

/**
 * A run that waits for a reader. What its last one found counts for the
 * commit that it read. Otherwise it gets an eligible reader from its risk
 * pool, with the head as GitHub has it now.
 */
export async function lookAtRead(
  run: Run,
  now: Date,
): Promise<ReaderToStart | undefined> {
  const { userId, pullRequest } = run;
  const { projects } = await readSettings(userId);
  // Its plan was taken out while its worker was still on it. Nothing of such a plan is read or merged.
  if (
    !projects.some(({ id }) => id === run.plan) ||
    !(await runIsApproved(run))
  ) {
    await end(run, "stopped", now);
    return undefined;
  }
  if (!pullRequest) return undefined;
  const hub = await hubOf(userId, pullRequest);
  const pull = await readPull(hub.client, hub);
  if (await isOver(run, pull, now)) return undefined;
  const readers = await readersOf(run);
  const last = readers.at(-1);
  if (!last) return newReader(run, pull, 1, now);
  if (!qualified(run, last)) {
    // A reader that started before pool routing cannot clear the pull request.
    if (last.endedAt === null) {
      if (last.state === "waits") {
        if (!(await retireWaitingReader(last, now))) return undefined;
      } else {
        const stopped = { state: "stopped", endedAt: now } as const;
        if (!(await changeRun(last, [last.state], stopped))) return undefined;
        if (last.workerRun) await workersOf(userId).stop(last.workerRun);
      }
    }
    return newReader(run, pull, readers.length + 1, now);
  }
  if (last.endedAt === null) {
    if (last.state !== "waits") return undefined;
    if (pull.mergeable === "CONFLICTING") {
      try {
        await returnConflict(run, pull.head, now);
      } finally {
        await retireWaitingReader(last, now);
      }
      return undefined;
    }
    if (last.commit === pull.head) return last;
    if (!(await retireWaitingReader(last, now))) return undefined;
    return newReader(run, pull, readers.length + 1, now);
  }
  const { state, toldAt } = last;
  // Only its own report ends a reader as `done` or `failed`.
  if ((state === "done" || state === "failed") && toldAt === null) {
    if (last.commit === pull.head) {
      await carryOut(run, last, now);
      return undefined;
    }
    // The head has moved since, so what it found doesn't count.
    await changeRun(last, [state], { toldAt: now });
  }
  // One that broke off found nothing. The next one starts an hour later, so one that keeps breaking off costs little.
  const since = now.getTime() - last.endedAt.getTime();
  const brokeOff =
    state === "stopped" && last.workerRun !== null && last.modelBackAt === null;
  if (brokeOff && since < HOUR_MS) return undefined;
  return newReader(run, pull, readers.length + 1, now);
}

async function newReader(
  run: Run,
  pull: Pull,
  attempt: number,
  now: Date,
): Promise<ReaderToStart | undefined> {
  const { head: commit, mergeable } = pull;
  if (mergeable === "CONFLICTING") {
    await returnConflict(run, commit, now);
    return undefined;
  }
  const { userId, pullRequest } = run;
  const settings = await readSettings(userId);
  const repo = settings.projects.find(({ id }) => id === run.plan)?.repo;
  if (repo === undefined) return undefined;
  const { choice } = pickReader(
    settings,
    await routingInputs(userId, now, settings),
    run,
  );
  if (!choice) return undefined;
  const { model } = choice;
  const routing = { ...routingOfRun(run), choice };
  const id = randomUUID();
  const specs = await noteOnSpecs(userId, repo, id);
  const reader = {
    ...{ id, issueId: run.issueId, task: run.task, plan: run.plan, model },
    ...{ attempt, version: run.version, startedAt: now },
    ...{ reads: run.id, commit, pullRequest },
    routing,
    text: textForReader({ ...run, routing }, repo, id, commit, specs),
  };
  return (await addRun(userId, reader))
    ? { ...reader, toldAt: null }
    : undefined;
}

/**
 * The workflows and the rest of `.github` decide over a repo's checks and its
 * deploy, as a folder, a file or a link, however it's spelled. The queue never
 * merges a change to that by itself: a reader is a model, and can be talked
 * into it. Other files that do, such as a build script, are the reader's to judge.
 */
const decidesChecks = (path: string) =>
  path.toLowerCase().split("/").includes(".github");

/**
 * A run that the version before this one started has no note of the worker that
 * added its task. The task's yes still says it then.
 */
async function withWhoAddedIt(run: Run): Promise<Run> {
  if (run.addedBy) return run;
  const yes = (await approvals(run.userId)).get(run.issueId);
  const addedBy = yes?.addedByRunId;
  if (!addedBy) return run;
  await changeRun(run, ["merging"], { addedBy });
  return { ...run, addedBy };
}

/**
 * One request in Approvals with the link, for a pull request that the queue
 * never merges by itself: it touches `.github`, or a worker added its task
 * and the owner never read that. The owner's yes is their own merge on
 * GitHub, and no button of ours merges it.
 */
async function askToMerge(run: Run): Promise<void> {
  const { userId, id, task } = run;
  const asked = ownersMerge(run);
  if (run.lastWords !== asked) {
    await changeRun(run, ["merging"], { lastWords: asked });
  }
  if (await isUnfinished(userId, MERGE_YOURSELF, id)) return;
  const text = run.addedBy
    ? "A worker added this task, and you haven't read it. Only you can merge its pull request."
    : "Its pull request changes the repo's checks or its deploy. Only you can merge it.";
  const notice = { title: `Task: ${task}`, text };
  await ask(userId, { kind: MERGE_YOURSELF, about: id, notice });
}

/**
 * A reader found its commit fine. The queue merges that one once its checks
 * passed, and no other, and one at a time for each repo: while a merge isn't
 * settled, something merged after it would keep it from being taken back.
 * That it merges is noted before GitHub is asked, and only from `merging`:
 * a Stop before that note ends the run and nothing is merged, and after it
 * the run is the queue's to finish. What the owner merged themselves at that
 * commit goes on like the queue's own. Returns why it isn't merged, where
 * that stays so until the owner does something.
 */
async function merge(noted: Run, now: Date): Promise<string | undefined> {
  if (!(await runIsApproved(noted))) {
    await end(noted, "stopped", now);
    return undefined;
  }
  const run = await withWhoAddedIt(noted);
  const { userId, pullRequest: url, commit } = run;
  if (!url || !commit) return undefined;
  const { client, repo, number } = await hubOf(userId, url);
  const ref = { repo, number };
  const pull = await readPull(client, ref);
  // The owner's own merge: it has the commit that was read.
  if (pull.state === "MERGED" && pull.head === commit && pull.mergeCommit) {
    await watch(run, pull.mergeCommit, now);
    return undefined;
  }
  if (await isOver(run, pull, now)) return undefined;
  if (pull.head !== commit) {
    // The head has moved, so that "fine" doesn't count. A new reader starts.
    await changeRun(run, ["merging"], { state: "read", commit: null });
    return undefined;
  }
  const readers = await readersOf(run);
  if (
    !readers.some(
      (reader) =>
        reader.state === "done" &&
        reader.commit === commit &&
        qualified(run, reader),
    )
  ) {
    await changeRun(run, ["merging"], { state: "read", commit: null });
    return undefined;
  }
  if (pull.mergeable === "CONFLICTING") {
    await returnConflict(run, commit, now);
    return undefined;
  }
  const { verdict } = await checksOf(client, repo, commit);
  // GitHub doesn't know yet whether it can be merged: asking made it find out.
  if (verdict === "running" || pull.mergeable === "UNKNOWN") return undefined;
  const changing = await hubOf(userId, url, true);
  if (verdict === "failed") {
    // Once more first: a test can fail by its own timing.
    const again = await runFailedAgain(changing.client, repo, commit);
    return again === "again" ? undefined : fail(run, FAILED_CHECKS, now);
  }
  // No checks yet isn't a repo without checks: only there, the reader's word is enough.
  if (verdict === "none" && (await hasWorkflows(client, repo))) {
    return "It has no checks, so the queue doesn't merge it.";
  }
  // A task that a worker added is one that the owner never read. And GitHub's
  // list for exactly this commit says what it would change on the main branch.
  const paths = run.addedBy
    ? undefined
    : await changedPaths(client, repo, pull.mainHead, commit);
  if (!paths || paths.some(decidesChecks)) {
    await askToMerge(run);
    return undefined;
  }
  const others = await listRuns(userId, now);
  const isBusy = others.some(
    ({ state, pullRequest }) =>
      SETTLING.includes(state) && repoOf(pullRequest) === repoOf(url),
  );
  // Pause once more, right before the merge: several calls to GitHub lie behind.
  if (isBusy || (await isHeld(userId, run.plan))) return undefined;
  const lands = { state: "landing", heardAt: new Date() } as const;
  if (!(await changeApprovedRun(run, ["merging"], lands))) return undefined;
  const landing = { ...run, ...lands };
  try {
    const title = titleOf(run, number);
    const merged = await mergeCommit(changing.client, ref, commit, title);
    if (verdict === "none") await end(landing, "done", now);
    else await watch(landing, merged, now);
  } catch (error) {
    // Only GitHub's own no says that nothing was merged. After anything else, the next look reads what became of it.
    const isNo = error instanceof ToolError && error.code !== "upstream";
    if (!isNo) throw error;
    // It waits again, since when it did before.
    const waits = { state: "merging", heardAt: run.heardAt } as const;
    if (!CLEAR_NO.includes(error.code)) {
      // Not for good, such as a rule of the repo: no failed try.
      await changeRun(landing, ["landing"], waits);
      throw error;
    }
    // Somebody can have merged or closed it meanwhile: the next look reads that too.
    const after = await readPull(client, ref);
    if (after.state !== "OPEN") return undefined;
    if (after.mergeable === "CONFLICTING") {
      if (await changeRun(landing, ["landing"], waits)) {
        await returnConflict(run, after.head, now);
      }
      return undefined;
    }
    // GitHub also says no right after another merge, and means "not yet". Only the same no twice is a failed try.
    const no = withWords(run, stamp(commit, error.message, error.preview));
    if (run.lastWords === no) return fail(landing, error.message, now);
    await changeRun(landing, ["landing"], { ...waits, lastWords: no });
  }
  return undefined;
}

/** After a merge, the main branch's checks say whether the task is done. */
const watch = (run: Run, merged: string, now: Date) =>
  changeRun(run, [run.state], {
    ...{ state: "merged", commit: merged },
    ...{ heardAt: now, toldAt: null },
  });

async function fail(run: Run, report: string, now: Date) {
  await end(run, "failed", now, { report });
  return undefined;
}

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
  if (await isOver(run, pull, now)) return;
  const since = now.getTime() - (run.heardAt ?? now).getTime();
  if (since > LOOK_MS) await changeRun(run, ["landing"], { state: "merging" });
}

const FAILED_CHECKS = "Its pull request's checks failed.";

/**
 * The same, and when a run has waited for its merge for an hour, the owner
 * hears it, once: it has no checks, or GitHub doesn't let the App merge it,
 * mostly because of a rule of the repo. Not for Pause, another merge in that
 * repo, checks that still run, or a merge that's the owner's own: those they
 * know of, or they pass by themselves.
 */
export async function lookAtMerge(run: Run, now: Date): Promise<void> {
  const { userId, task } = run;
  const answer = await merge(run, now).catch((error: unknown) => error);
  const isError = answer !== undefined && typeof answer !== "string";
  const isRefused =
    answer instanceof ToolError &&
    (answer.code === "unauthorized" || answer instanceof RepoIsOff);
  const why = isRefused ? answer.message : isError ? undefined : answer;
  const since = now.getTime() - (run.heardAt ?? now).getTime();
  const tells = why !== undefined && since >= HOUR_MS && run.toldAt === null;
  if (tells && (await changeRun(run, ["merging"], { toldAt: now }))) {
    notify(userId, async () => ({
      title: `Task: ${task}`,
      text: `Its pull request has waited for its merge for an hour. ${why}`,
      path: TASKS,
    }));
  }
  if (isError) throw answer;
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
) {
  let commit = parent;
  for (let step = 0; step < STEPS_BACK && commit; step++) {
    const before = await checksOf(client, repo, commit);
    if (before.verdict !== "none") return before.verdict;
    commit = before.parent;
  }
  return "none";
}

/**
 * Merged by the queue, and the main branch's checks say whether the task is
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
  const { verdict, parent } = await checksOf(client, repo, commit);
  const since = now.getTime() - (run.heardAt ?? now).getTime();
  // With none after half an hour, the main branch has none for this change.
  if (verdict === "running" || (verdict === "none" && since < NO_CHECKS_MS)) {
    return;
  }
  if (verdict !== "failed") return end(run, "done", now);
  const before = await checksBefore(hub, parent);
  if (before === "running") return;
  if (before !== "passed") return stopPlan(run, "red before", now);
  if (await readPause(userId)) return;
  const changing = await hubOf(userId, url, true);
  const again = await runFailedAgain(changing.client, repo, commit);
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
