import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  MachineCordoned,
  NotSure,
  StartDeferred,
  ToolError,
} from "@agent-tools/internal";
import { waitUntil } from "@vercel/functions";
import { askedOf } from "../approvals/asked";
import { daily } from "../clock/daily";
import type { Job } from "../clock/job";
import { jobIsDue } from "../clock/tell";
import { resumeInPlace } from "../db/cordons";
import { destinationOf, fleet, occupied } from "../db/fleet";
import { readPause } from "../db/pause";
import {
  type Approved,
  addRun,
  approvals,
  changeRun,
  deferUnsentStart,
  doneByPlan,
  endedRuns,
  findRun,
  leavePlan,
  listRuns,
  modelsOut,
  ownersWithAYes,
  ownersWithRuns,
  type Picked,
  placeOf,
  type Run,
  type RunChange,
  type RunState,
  readSettings,
  removeRun,
  requestOf,
  saveSettings,
  stopping,
  takeBack,
  waitingFor,
} from "../db/queue";
import { ask, isUnfinished } from "../decisions/ask";
import { workerMachines } from "../machines/worker-machines";
import { notify } from "../notify/notify";
import { codeOf } from "../server/trace";
import { workersOf } from "../workers";
import { drainsOf, lookAtCheckpoint } from "./drain";
import { effortOf } from "./effort";
import { repoOf, reposOff } from "./github";
import { type PlanIssue, putBack, readIssues, start } from "./linear";
import {
  askToGoOn,
  lookAtLanding,
  lookAtMain,
  lookAtMerge,
  lookAtRead,
  lookAtRevert,
} from "./merge";
import { patience } from "./patience";
import {
  CLEAR_NO,
  end,
  endRequests,
  FAILED_TWICE,
  isHeld,
  LOOK_MS,
  MOST_TRIES,
  needsOwner,
  OPEN,
  pausedPlans,
  refuseStart,
  retireWaitingReader,
  TASKS,
} from "./runs";
import { noteOnSpecs } from "./specs";
import {
  answered,
  couldStart,
  isBlocked,
  NEVER,
  NEVER_MAIN,
  primaryOnly,
  stamp,
  textFor,
  versionOf,
  withWords,
} from "./text";

const HOUR_MS = 3_600_000;
/** After this much silence a worker is asked not to wait any longer. Longer than any of its own steps should take. */
const WAIT_MS = 1_800_000;

// The queue gives out the work: it looks how each run is doing, and starts
// the next task where a worker's place is free. It looks whenever a worker
// reports or the owner answers, and every 15 minutes as the net, for as long
// as something could happen by itself.

/** Pause and the number of workers, asked right before each start: whatever runs the workers knows neither. */
async function mayStart(run: Pick<Run, "userId" | "id" | "plan">) {
  if (await isHeld(run.userId, run.plan)) return false;
  if ((await fleet(run.userId)).length > 0) return true;
  return (await placeOf(run)) <= (await readSettings(run.userId)).workers;
}

/** A known unsent start can wait without holding a worker place. */
const waitsForDestination = ({
  state,
  cordonedMachines,
  startEnvironment,
  pendingLaunches,
  startDeferred,
}: Pick<
  Run,
  | "state"
  | "cordonedMachines"
  | "startEnvironment"
  | "pendingLaunches"
  | "startDeferred"
>) =>
  state === "waits" &&
  (cordonedMachines !== null || startDeferred) &&
  startEnvironment === null &&
  pendingLaunches === 0;

/**
 * Starts the worker of a run that has none yet. After an answer that got
 * lost, the next look sends the same again: it's the same request, so never a
 * second worker. The text is the one in our own row, and nobody else's.
 * Returns false when the run waits for an eligible destination without a place.
 */
async function send(
  run: Pick<Run, "userId" | "id" | "issueId" | "task" | "text" | "model"> &
    Pick<Run, "plan" | "state" | "startedAt" | "toldAt"> &
    Partial<
      Pick<
        Run,
        "reads" | "startEnvironment" | "pendingLaunches" | "primaryOnly"
      >
    >,
  repo: string | undefined,
  now: Date,
  previousEnvironment?: string,
): Promise<boolean> {
  if (repo === undefined || !(await mayStart(run))) return true;
  const { userId, id: requestId, text, model } = run;
  const workers = workersOf(userId);
  const effort = effortOf(await readSettings(userId), model);
  const job = {
    requestId,
    text,
    model,
    effort,
    repo,
    ...(run.primaryOnly && { primaryOnly: true }),
    ...(previousEnvironment && { previousEnvironment }),
    ...(run.startEnvironment && { environment: run.startEnvironment }),
    ...(run.pendingLaunches === null && { recoverPrimary: true as const }),
  };
  const workerRun = await workers.start(job).catch(async (error) => {
    if (error instanceof MachineCordoned) {
      await changeRun(run, ["waits"], {
        cordonedMachines: [...error.machines],
        startDeferred: false,
      });
      return undefined;
    }
    // A clear no is a failed try with what it says as the report, so after the second one the owner reads what to do.
    // A reader has no tries: it waits, and the owner hears of it.
    const isClear = error instanceof ToolError && CLEAR_NO.includes(error.code);
    if (isClear && !run.reads && (await refuseStart(run, now, error.message))) {
      return undefined;
    }
    const deferred =
      error instanceof StartDeferred && (await deferUnsentStart(run));
    const since = run.startedAt?.getTime() ?? now.getTime();
    if (
      !run.toldAt &&
      now.getTime() - since >= HOUR_MS &&
      (await changeRun(run, ["waits"], { toldAt: now }, { toldAt: null }))
    ) {
      notify(userId, async () => ({
        title: `Task: ${run.task}`,
        text: "Its worker couldn't start.",
        path: TASKS,
      }));
    }
    if (deferred) return undefined;
    throw error;
  });
  if (workerRun === undefined) {
    const latest = await findRun(userId, requestId);
    return !latest || !waitsForDestination(latest);
  }
  const works = {
    state: "works",
    workerRun,
    pendingLaunches: 0,
    startDeferred: false,
    heardAt: now,
    toldAt: null,
    cordonedMachines: null,
  };
  if (await changeRun(run, ["waits"], works as RunChange)) return true;
  // The owner stopped it while it started: then this worker is nobody's. After
  // another look that was faster, it's that look's worker too, and it stays.
  if ((await findRun(userId, requestId))?.endedAt !== null) {
    await workers.stop(workerRun);
  }
  return true;
}

/**
 * A worker that waits for GitHub holds its place. So after half an hour of
 * silence it's told to report instead, once for each thing that it said last:
 * from then on it's the queue that waits. Noted before it's written, so a
 * worker is rather not told than told at every look.
 */
async function urge(run: Run, lastWords: string): Promise<void> {
  if (!run.workerRun || (await readPause(run.userId))) return;
  if (!(await changeRun(run, ["works"], { lastWords }))) return;
  const text = `You've said nothing for half an hour. If you're waiting for GitHub's checks on your pull request, stop waiting and report it now, and say that they weren't over: the queue only merges it once they passed. If you're working on something else, go on. ${NEVER_MAIN}`;
  try {
    await workersOf(run.userId).write(run.workerRun, text);
  } catch (error) {
    if (!(error instanceof MachineCordoned)) throw error;
    await changeRun(
      run,
      ["works"],
      { lastWords: run.lastWords },
      { lastWords },
    );
  }
}

/** Silence only tells the owner, once, and so does a worker that asks where it runs. Nothing gets stopped. */
async function hear(run: Run, words: string, asks: boolean, now: Date) {
  const lastWords = withWords(run, stamp(asks, words));
  // What it said last, and that it was asked to go on since.
  const urged = withWords(run, stamp(asks, words, "urged"));
  const isNew = ![lastWords, urged].includes(run.lastWords ?? "");
  const quietFor = now.getTime() - (run.heardAt ?? now).getTime();
  const isQuiet = run.toldAt === null && quietFor >= HOUR_MS;
  const waits = !asks && !run.reads && !isNew && run.lastWords !== urged;
  if (waits && quietFor >= WAIT_MS) await urge(run, urged);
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
    // Only a reader's own report says what it found. One that broke off found nothing, and the next one reads.
    await end(run, run.reads ? "stopped" : "failed", now, {
      ...(lastMessage && { report: lastMessage }),
    });
  } else if (state === "out-of-usage") {
    // The next model in the owner's order takes the task over.
    const modelBackAt = backAt ?? new Date(now.getTime() + HOUR_MS);
    await end(run, "stopped", now, { modelBackAt });
  } else {
    // Somebody stopped it, and only the owner starts it again. After a reader, the next one reads.
    if (!run.reads) await takeBack(userId, issueId);
    await end(run, "stopped", now);
  }
}

/**
 * A worker that waits for the owner's answer to a call of its own hears that
 * they answered, or that the request ended without them. The words are ours:
 * the tool's name, yes or no, and how to get what came of it. Never that
 * itself. Only the run that named the request is written to, and only while
 * it still waits for it. The run changes first and in one step, so two looks
 * at once write once. Nothing is written while the owner's agents are paused.
 *
 * With per-machine capacity it goes on when a place opens in its original machine.
 */
async function lookAtRequest(run: Run, request: string, now: Date) {
  const { userId, workerRun } = run;
  if (!workerRun) return;
  const text = answered(await askedOf(userId, request), request);
  if (!text || (await readPause(userId))) return;
  const waits = waitingFor(request);
  const going = { state: "works", heardAt: now, toldAt: null } as const;
  if (!(await resumeInPlace(run, { ...going, lastWords: null }))) {
    return;
  }
  try {
    const never = run.reads ? NEVER : NEVER_MAIN;
    await workersOf(userId).write(workerRun, `${text}\n\n${never}`);
  } catch (error) {
    const works = { ...run, state: "works" } as const;
    if (error instanceof MachineCordoned) {
      await changeRun(works, ["works"], { state: "asks", lastWords: waits });
    } else if (error instanceof ToolError && CLEAR_NO.includes(error.code)) {
      // Its worker is gone for good. A failed try, and after a reader, the next one reads.
      const report = "Its worker was gone when the owner had answered.";
      await end(works, run.reads ? "stopped" : "failed", now, { report });
    } else if (!(error instanceof NotSure)) {
      // The next look writes it again. When nobody knows whether it arrived, twice would arrive twice.
      await changeRun(works, ["works"], { state: "asks", lastWords: waits });
      throw error;
    }
  }
}

/**
 * Takes one task. Undefined if it failed twice, already has a run, or changed
 * in Linear. A cordoned start keeps its place in line without taking a worker.
 */
async function begin(
  userId: string,
  issue: PlanIssue,
  yes: Approved,
  picked: Picked,
  model: string,
  now: Date,
): Promise<"taken" | "deferred" | undefined> {
  const before = await endedRuns(userId, issue.id);
  const failed = before.filter(
    ({ state, endedAt }) =>
      state === "failed" && endedAt !== null && endedAt >= yes.approvedAt,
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
    return undefined;
  }
  const id = randomUUID();
  const left = before.find(
    ({ pullRequest, report, question }) => pullRequest || report || question,
  );
  const specs = await noteOnSpecs(userId, picked.repo);
  const run = {
    ...{ userId, id, issueId: issue.id, task: issue.identifier },
    ...{ plan: picked.id, attempt: failed.length + 1, model },
    primaryOnly: primaryOnly(issue),
    // The very text that the owner's yes was just compared with.
    text: textFor(issue, picked, id, left, specs),
    ...{ version: yes.version, addedBy: yes.addedByRunId },
  };
  // The run is saved before anything starts, and Linear says no to a second taker.
  if (!(await addRun(userId, run))) return undefined;
  if (!(await start(userId, issue.id))) {
    await removeRun(run);
    return undefined;
  }
  // Only a run that Linear knows of gets a worker.
  if (!(await changeRun(run, ["waits"], { startedAt: now }))) {
    await putBack(userId, issue.id);
    return undefined;
  }
  // It has its place, and the next look sends it again.
  const saved = { ...run, startedAt: now, toldAt: null };
  const hasPlace = await send(
    { ...saved, state: "waits" },
    picked.repo,
    now,
    before[0] && (destinationOf(before[0], "") || undefined),
  ).catch((error) => {
    console.error(`The queue couldn't start a worker: ${codeOf(error)}`);
    return true;
  });
  return hasPlace ? "taken" : "deferred";
}

/**
 * A plan that's finished leaves the queue by itself, so that the owner never
 * has to clean up: the queue did at least one task of it, Linear has no open
 * issue of it, no run of it is still open, and it isn't paused. A project
 * that never had a task done stays: it may be one that's still being filled.
 * It leaves as when the owner takes it out, so nothing of it starts again
 * without a new yes. Nobody is told: the Tasks page shows it for a week,
 * which `finishedPlans` works out from what's done.
 */
async function letGo(
  userId: string,
  projects: readonly Picked[],
  now: {
    readonly issues: readonly PlanIssue[];
    readonly open: readonly Run[];
    readonly paused: ReadonlySet<string>;
  },
  since: Date,
): Promise<void> {
  const done = await doneByPlan(userId);
  for (const { id } of projects) {
    const isFinished =
      done.has(id) &&
      !now.paused.has(id) &&
      !now.issues.some(({ plan }) => plan === id) &&
      !now.open.some(({ plan }) => plan === id);
    if (!isFinished || !(await leavePlan(userId, id, since))) continue;
    await endRequests(userId, id);
  }
}

/** Repo and model both decide which machine can take a job. */
const dispatchKey = (repo: string, model: string, primaryOnly = false) =>
  JSON.stringify([repo.toLowerCase(), model, primaryOnly]);

/** Starts what's ready where a place is free, in Linear's order, and nothing in a repo that's off. Then notes whether anything more can start by itself. */
async function fill(
  userId: string,
  now: Date,
  onlyPrimary = false,
): Promise<void> {
  const paused = await pausedPlans(userId);
  const settings = await readSettings(userId);
  const { workers, models, toldLowAt, restsSince } = settings;
  const fleetSettings = await fleet(userId);
  const primary = fleetSettings.find((machine) => machine.primary);
  const isOff = await reposOff(userId);
  const projects = settings.projects.filter(({ repo }) => !isOff(repo));
  const day = new Date(now.getTime() - 24 * HOUR_MS);
  const runs = await listRuns(userId, day);
  const open = runs.filter(({ endedAt }) => endedAt === null);
  const repoByPlan = new Map(projects.map(({ id, repo }) => [id, repo]));
  const blockedJobs = new Set(
    open.filter(waitsForDestination).flatMap(({ plan, model, primaryOnly }) => {
      if (paused.has(plan)) return [];
      const repo = repoByPlan.get(plan);
      return repo ? [dispatchKey(repo, model, primaryOnly)] : [];
    }),
  );
  const busy = new Set(open.map(({ issueId }) => issueId));
  const yeses = await approvals(userId);
  const ids = projects.map(({ id }) => id);
  const { issues, hasMore } =
    ids.length > 0
      ? await readIssues(userId, ids)
      : { issues: [], hasMore: false };
  // The owner's yes stands for the text that the issue has now, and this read is the one that a worker gets.
  let line = issues.filter(
    (issue) =>
      couldStart(issue) &&
      !busy.has(issue.id) &&
      !paused.has(issue.plan ?? "") &&
      yeses.get(issue.id)?.version === versionOf(issue),
  );
  const out = await modelsOut(userId, now);
  const model = models.find((id) => !out.has(id));
  let free = primary
    ? workers +
      fleetSettings
        .filter((machine) => !machine.primary)
        .reduce((total, machine) => total + machine.capacity, 0) -
      (await occupied(userId, primary.environment)).length
    : workers -
      open.filter(
        (run) =>
          run.state === "works" ||
          (run.state === "waits" && !waitsForDestination(run)),
      ).length;
  if (
    model !== undefined &&
    free > 0 &&
    line.some((issue) => !isBlocked(issue)) &&
    !(await readPause(userId)) &&
    (await workersOf(userId).blockedMachines()).length === 0
  ) {
    const ready = line.filter(
      (issue) => !isBlocked(issue) && (!onlyPrimary || primaryOnly(issue)),
    );
    if (primary)
      ready.sort(
        (one, other) => Number(primaryOnly(other)) - Number(primaryOnly(one)),
      );
    for (const issue of ready) {
      if (free <= 0) break;
      const yes = yeses.get(issue.id);
      const picked = projects.find(({ id }) => id === issue.plan);
      if (!yes || !picked) continue;
      const job = dispatchKey(picked.repo, model, primaryOnly(issue));
      // A run already waits for this repo and model. Jobs that can use another
      // destination still get a turn.
      if (blockedJobs.has(job)) continue;
      // Whatever comes of it, it's in line no more: it has a place, or it's the owner's.
      line = line.filter(({ id }) => id !== issue.id);
      const pickup = await begin(userId, issue, yes, picked, model, now);
      if (pickup === "taken") free--;
      if (pickup === "deferred") blockedJobs.add(job);
    }
  }
  if (onlyPrimary) return;
  // "The queue runs low": a place is free and nothing can start. Said once,
  // until it has been filled again, and only if something ran. A queue that's
  // low or has no model rests, whether anything ran or not: the net has
  // nothing to look for then.
  const isLow = free > 0 && blockedJobs.size === 0 && line.every(isBlocked);
  const rests = isLow || models.length === 0;
  // They know why nothing starts where they switched all of the repos off.
  const isAllOff = projects.length === 0 && settings.projects.length > 0;
  const tells = isLow && !toldLowAt && runs.length > 0 && !isAllOff;
  const change = {
    ...(rests !== (restsSince !== null) && { restsSince: rests ? now : null }),
    ...(toldLowAt && !isLow && { toldLowAt: null }),
    ...(tells && { toldLowAt: now }),
  };
  if (Object.keys(change).length > 0) await saveSettings(userId, change);
  // Only by a list that's all of Linear's: otherwise a project without an issue here may still have some.
  // One whose repo is off isn't in `projects`, because nothing of it was read. It stays in the queue.
  if (!hasMore) await letGo(userId, projects, { issues, open, paused }, now);
  if (!tells) return;
  notify(userId, async () => ({
    title: "Tasks",
    text: "The queue runs low.",
    path: TASKS,
  }));
}

/** What a reader can be while it isn't over. */
const WITH_A_READER: readonly RunState[] = [
  "waits",
  "works",
  "asks",
  "checkpoint",
];

/** One look for one owner. What goes wrong with one run doesn't stop the others. */
export async function look(userId: string, now: Date): Promise<void> {
  const { projects } = await readSettings(userId);
  // Asked again here when the request got lost: a plan is never paused in silence.
  for (const run of await stopping(userId)) await askToGoOn(run);
  const isOff = await reposOff(userId);
  const drains = await drainsOf(userId);
  const configured = await fleet(userId);
  const primary = configured.find((one) => one.primary);
  const reachable =
    primary &&
    new Set(
      (await workerMachines(userId))
        .filter((machine) => machine.online ?? machine.canStart)
        .map(({ id }) => id),
    );
  const flexible: { run: Run; repo: string | undefined }[] = [];
  const listedRuns = await listRuns(userId, now);
  if (primary)
    listedRuns.sort(
      (one, other) => Number(other.primaryOnly) - Number(one.primaryOnly),
    );
  for (const listed of listedRuns) {
    try {
      const repo = projects.find(({ id }) => id === listed.plan)?.repo;
      const author = listed.reads && (await findRun(userId, listed.reads));
      const isReading = WITH_A_READER.includes(listed.state);
      const machine = destinationOf(listed, "");
      if (
        reachable &&
        machine &&
        (listed.workerRun || listed.pendingLaunches) &&
        ["waits", "works", "asks", "checkpoint"].some(
          (state) => state === listed.state,
        ) &&
        !reachable.has(machine)
      )
        continue;
      if (listed.state === "checkpoint" && author && author.state !== "read") {
        await end(listed, "stopped", now, {}, OPEN);
        continue;
      }
      if (
        await lookAtCheckpoint(
          listed,
          drains,
          now,
          repo !== undefined && !isOff(repo),
        )
      )
        continue;
      if (author && (author.state !== "read" || !isReading)) {
        // Its author doesn't wait for it any more, so it has nothing to say.
        // Or the version before this one took its "fine" for a task's own, and nothing of a reader's is ever merged.
        if (listed.state === "waits") {
          await retireWaitingReader(listed, now);
        } else {
          if (listed.workerRun) await workersOf(userId).stop(listed.workerRun);
          await end(listed, "stopped", now, {}, OPEN);
        }
        continue;
      }
      if (repo !== undefined && isOff(repo)) {
        // A worker that's there goes on. All else waits, and is no failed try.
        if (listed.state === "works") await lookAtWorker(listed, now);
        continue;
      }
      const reader = listed.state === "read" && (await lookAtRead(listed, now));
      if (reader) {
        await send({ ...reader, state: "waits", userId }, repo, now);
      }
      // What a reader found is carried out by now, so a merge doesn't wait for the next look.
      const read =
        listed.state === "read" && (await findRun(userId, listed.id));
      const run = read || listed;
      if (run.state === "works") await lookAtWorker(run, now);
      const request = requestOf(run);
      if (request !== undefined) await lookAtRequest(run, request, now);
      if (run.state === "landing") await lookAtLanding(run, now);
      if (run.state === "merged") await lookAtMain(run, now);
      if (run.state === "reverting") await lookAtRevert(run, now);
      if (run.state === "merging" && !(await isHeld(userId, run.plan))) {
        await lookAtMerge(run, now);
      }
      // A reader only starts once its author's pull request has been checked.
      if (run.state !== "waits" || run.reads) continue;
      if (run.startedAt) {
        if (
          primary &&
          !run.primaryOnly &&
          run.pendingLaunches === 0 &&
          run.startEnvironment === null
        ) {
          flexible.push({ run, repo });
        } else {
          await send(run, repo, now);
        }
      } else if (now.getTime() - run.createdAt.getTime() > LOOK_MS) {
        // Linear never said that it started, and no look is at it any more.
        // Undone, so the task is compared anew.
        await putBack(userId, run.issueId);
        await removeRun(run);
      }
    } catch (error) {
      console.error(`The queue couldn't look at a run: ${codeOf(error)}`);
    }
  }
  if (flexible.length > 0) {
    await fill(userId, now, true);
    for (const { run, repo } of flexible) {
      await send(run, repo, now).catch((error) =>
        console.error(`The queue couldn't retry a launch: ${codeOf(error)}`),
      );
    }
  }
  await fill(userId, now);
}

/** The owners that the net looks at: where something could happen by itself. A queue that's paused or low starts nothing. */
async function ownersDue(): Promise<string[]> {
  const waiting = await ownersWithAYes(false);
  const paused = await Promise.all(waiting.map(readPause));
  const going = waiting.filter((_, index) => paused[index] === undefined);
  return [...new Set([...(await ownersWithRuns()), ...going])];
}

/**
 * After a merge or a checkpoint report, stay for the checks or the worker's
 * turn to end. The next task or a finished drain can show before the net.
 */
async function stayForSettling(userId: string, until: number): Promise<void> {
  const pending = async () => {
    const isOff = await reposOff(userId);
    return (await listRuns(userId, new Date())).filter(
      ({ state, pullRequest, checkpointedAt, resumedAt }) =>
        (state === "merged" && !isOff(repoOf(pullRequest) ?? "")) ||
        (state === "works" && checkpointedAt !== null && resumedAt === null),
    );
  };
  let waiting = await pending();
  if (waiting.length === 0) return;
  while (Date.now() + patience.everyMs < until) {
    await sleep(patience.everyMs);
    const drains = await drainsOf(userId);
    for (const run of waiting) {
      if (run.state === "merged") await lookAtMain(run, new Date());
      else await lookAtCheckpoint(run, drains, new Date(), false);
    }
    waiting = await pending();
    if (waiting.length === 0) return look(userId, new Date());
  }
}

async function lookAtAll(owners: readonly string[], now: Date): Promise<void> {
  const until = Date.now() + patience.stayMs;
  for (const userId of owners) {
    try {
      await look(userId, now);
      await stayForSettling(userId, until);
    } catch (error) {
      console.error(`The queue couldn't look: ${codeOf(error)}`);
    }
  }
}

/**
 * The net, every 15 minutes while a run has or waits for a worker, a reader,
 * a merge, the main branch's checks, a revert or the owner's answer to a call
 * of its worker, or a yes is left that could start something. Two starts can take longer than a job has, so the look
 * goes on after the job is done.
 */
export const queueJob: Job = {
  name: "queue",
  due: async (now) => ((await ownersDue()).length > 0 ? now : null),
  run: async (now) => waitUntil(lookAtAll(await ownersDue(), now)),
};

/** Once a day, for what somebody changed in Linear by hand while the queue was low or paused. */
export const dailyLook = daily("queue-daily", async () =>
  waitUntil(lookAtAll(await ownersWithAYes(true), new Date())),
);

/**
 * A look right now, for who only wants the next one to start: a report or an
 * answer was saved, whatever this does. Nobody waits for it, because starting
 * workers can take longer than they have. Then the clock hears whether the
 * net has something to look for.
 */
export function lookSoon(userId: string): void {
  const now = new Date();
  const soon = async () => {
    await lookAtAll([userId], now);
    await jobIsDue(queueJob.name, await queueJob.due(now));
  };
  waitUntil(
    soon().catch((error) =>
      console.error(`The queue couldn't tell the clock: ${codeOf(error)}`),
    ),
  );
}
