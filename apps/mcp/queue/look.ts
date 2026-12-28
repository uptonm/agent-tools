import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  MachineCordoned,
  NotSure,
  StartDeferred,
  ToolError,
} from "@agent-tools/internal";
import { waitUntil } from "@vercel/functions";
import {
  answerForWorker,
  askedOf,
  keepWorkerReceipt,
  recoverWorkerApprovals,
} from "../approvals/asked";
import { daily } from "../clock/daily";
import type { Job } from "../clock/job";
import { jobIsDue } from "../clock/tell";
import { resumeInPlace } from "../db/cordons";
import { currentDrains, type Drain, progressOf } from "../db/drains";
import { destinationOf, fleet, occupied } from "../db/fleet";
import { readPause } from "../db/pause";
import {
  type Approved,
  addTaskRun,
  approvals,
  changeObservedRun,
  changeRun,
  claimHandoffNotice,
  deferUnsentStart,
  dispatchRun,
  doneByPlan,
  endedRuns,
  endRun,
  findRun,
  finishHandoff,
  isSending,
  leavePlan,
  listRuns,
  modelsOut,
  ownersWithAYes,
  ownersWithRuns,
  type Picked,
  placeOf,
  type Run,
  type RunChange,
  readSettings,
  rememberPickupLabels,
  removeRun,
  requestOf,
  saveSettings,
  sendingRequest,
  stopAndWithdraw,
  stopping,
  waitingFor,
  workerTasks,
} from "../db/queue";
import { ask, isUnfinished, waitingAbout } from "../decisions/ask";
import { workerMachines } from "../machines/worker-machines";
import { notify } from "../notify/notify";
import { codeOf } from "../server/trace";
import { workersOf } from "../workers";
import { drainsOf, lookAtCheckpoint } from "./drain";
import { effortOf } from "./effort";
import { earlierPullOf, repoOf, reposOff } from "./github";
import { pickupLabels } from "./labels";
import {
  type PlanIssue,
  putBack,
  readIssues,
  readPickupIssue,
  start,
  startBacklog,
} from "./linear";
import {
  askToGoOn,
  lookAtLanding,
  lookAtMain,
  lookAtPull,
  lookAtRevert,
} from "./merge";
import { observeDrain } from "./observe-drain";
import { patience } from "./patience";
import { modelPools } from "./pools";
import { builderNeedsHandoff, pickBuilder, routingInputs } from "./routing";
import {
  CLEAR_NO,
  end,
  endQuestions,
  endRequests,
  FAILED_TWICE,
  HOUR_MS,
  isHeld,
  LOOK_MS,
  MOST_TRIES,
  OPEN,
  pausedPlans,
  QUIET_WORKER,
  RUN_STATES,
  refuseStart,
  retireWaitingReader,
  TASK_PAUSED,
  TASKS,
  tellWorker,
  unreviewedReportOf,
  writeWorker,
} from "./runs";
import type { SelectionInputs } from "./selection";
import { noteOnSpecs } from "./specs";
import {
  answered,
  approvalVersion,
  couldStart,
  hasCurrentYes,
  isBlocked,
  isResearch,
  primaryOnly,
  retrySpecWithRun,
  stamp,
  taskContext,
  textFor,
  undeliveredApproval,
  WORKER_RULES,
  withApprovalContext,
  withWords,
} from "./text";
import {
  clearOldUpdate,
  deliverAnswer,
  handleCompletedTurn,
  sendingAnswer,
  WAIT_MS,
} from "./worker-turn";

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

async function jobOf(
  run: Pick<Run, "userId" | "id" | "text" | "model"> &
    Partial<
      Pick<
        Run,
        | "routing"
        | "startEnvironment"
        | "pendingLaunches"
        | "primaryOnly"
        | "previousEnvironment"
      >
    >,
  repo: string | undefined,
) {
  const { userId, id: requestId, text, model } = run;
  const effort = run.routing?.choice
    ? (run.routing.choice.effort ?? undefined)
    : effortOf(await readSettings(userId), model);
  return {
    requestId,
    text,
    model,
    effort,
    repo,
    ...(run.primaryOnly && { primaryOnly: true }),
    ...(run.previousEnvironment && {
      previousEnvironment: run.previousEnvironment,
    }),
    ...(run.startEnvironment && { environment: run.startEnvironment }),
    ...(run.pendingLaunches === null && { recoverPrimary: true as const }),
  };
}

async function releaseHandoff(
  run: Pick<Run, "userId" | "id" | "issueId" | "version">,
  now: Date,
) {
  await finishHandoff(run, now, async (pending) => {
    const { userId, issueId, startedAt, createdAt } = pending;
    const heardAt = pending.startAdmittedAt ?? pending.heardAt;
    // The look that reserved it can still be moving the issue in Linear.
    if (!startedAt && now.getTime() - createdAt.getTime() <= LOOK_MS)
      return false;
    const workers = workersOf(userId);
    let worker = pending.workerRun;
    if (!worker && heardAt) {
      // Give an outstanding start time to settle. After a lost reply only
      // look for an existing worker. This run must never launch again.
      if (now.getTime() - heardAt.getTime() <= LOOK_MS) return false;
      worker =
        (await workers.find({
          requestId: pending.id,
          model: pending.model,
          text: pending.text,
          ...(pending.previousEnvironment && {
            previousEnvironment: pending.previousEnvironment,
          }),
          ...(pending.startEnvironment && {
            environment: pending.startEnvironment,
          }),
        })) ?? null;
    }
    if (worker) {
      await workers.stop(worker).catch((error: unknown) => {
        if (!(error instanceof ToolError && error.code === "not_found"))
          throw error;
      });
    }
    await putBack(userId, issueId);
    return true;
  }).catch(async (error) => {
    const task = await claimHandoffNotice(
      run,
      now,
      new Date(now.getTime() - HOUR_MS),
    );
    if (task)
      notify(run.userId, async () => ({
        reason: "question",
        context: task,
        from: "Tasks",
        title: `Task: ${task}`,
        text: "Its old worker couldn't be stopped.",
        path: TASKS,
      }));
    throw error;
  });
}

const LAUNCH_RELEASED = Symbol();

/**
 * Starts the worker of a run that has none yet. After an answer that got
 * lost, the next look sends the same again: it's the same request, so never a
 * second worker. The text is the one in our own row, and nobody else's.
 * Releases the place when the start is conclusively unsent and deferred.
 */
async function send(
  run: Pick<
    Run,
    "userId" | "id" | "issueId" | "task" | "text" | "model" | "version"
  > &
    Pick<Run, "plan" | "state" | "startedAt" | "toldAt"> &
    Partial<
      Pick<
        Run,
        | "reads"
        | "routing"
        | "startEnvironment"
        | "pendingLaunches"
        | "primaryOnly"
        | "previousEnvironment"
      >
    >,
  repo: string | undefined,
  now: Date,
): Promise<"holds" | "released"> {
  if (!run.reads && (await findRun(run.userId, run.id))?.state === "handoff") {
    await releaseHandoff(run, now);
    return "released";
  }
  if (repo === undefined || !(await mayStart(run))) return "holds";
  const { userId, id: requestId } = run;
  const workers = workersOf(userId);
  const job = await jobOf(run, repo);
  if (
    !run.reads &&
    !(await changeRun(run, ["waits"], { heardAt: new Date() }))
  ) {
    await releaseHandoff(run, now);
    return "released";
  }
  const dispatch = async (launch: () => Promise<string>) => {
    const worker = await dispatchRun(run, launch);
    if (worker === undefined) throw LAUNCH_RELEASED;
    return worker;
  };
  const workerRun = await workers.start(job, dispatch).catch(async (error) => {
    if (error === LAUNCH_RELEASED) {
      if (!run.reads) await releaseHandoff(run, now);
      return undefined;
    }
    if (error instanceof MachineCordoned) {
      await changeRun(run, ["waits"], {
        cordonedMachines: [...error.machines],
        startDeferred: false,
      });
      return undefined;
    }
    if (error instanceof ToolError && error.code === "rate_limited") {
      const saved = await findRun(userId, requestId);
      const stopped =
        saved &&
        (await endRun(
          saved,
          ["waits"],
          {
            state: "stopped",
            now,
            more: { modelBackAt: new Date(now.getTime() + HOUR_MS) },
            onlyUnsent: true,
          },
          () => putBack(userId, saved.issueId),
        ));
      if (stopped) return undefined;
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
        reason: "question",
        context: run.task,
        from: "Tasks",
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
    return !latest || latest.endedAt !== null || waitsForDestination(latest)
      ? "released"
      : "holds";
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
  if (await changeRun(run, ["waits"], works as RunChange)) return "holds";
  if (await changeRun(run, ["handoff"], { workerRun })) {
    await releaseHandoff(run, now);
    return "released";
  }
  // The owner stopped it while it started: then this worker is nobody's. After
  // another look that was faster, it's that look's worker too, and it stays.
  if ((await findRun(userId, requestId))?.endedAt !== null) {
    await workers.stop(workerRun);
    return "released";
  }
  return "holds";
}

/**
 * A worker that waits for GitHub holds its place. So after half an hour of
 * silence it's told to report instead, once for each thing that it said last:
 * from then on it's the queue that waits. Noted before it's written, so a
 * worker is rather not told than told at every look.
 */
async function urge(run: Run, lastWords: string): Promise<boolean> {
  if (!run.workerRun || (await readPause(run.userId))) return false;
  if (!(await changeObservedRun(run, { lastWords }))) return false;
  const text = `You've been quiet for half an hour. If you're waiting for GitHub's checks, check their status and fix any failures. Keep going with your task. ${WORKER_RULES}`;
  try {
    await writeWorker(run, text);
    return true;
  } catch (error) {
    if (!(error instanceof MachineCordoned)) throw error;
    await changeObservedRun(
      { ...run, lastWords },
      { lastWords: run.lastWords },
    );
    return false;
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
  const reminded = run.workerTurn?.kind;
  const waits =
    !asks &&
    !run.reads &&
    !isNew &&
    run.lastWords !== urged &&
    reminded !== "reminding" &&
    reminded !== "reminded" &&
    reminded !== "quiet";
  const didUrge = waits && quietFor >= WAIT_MS && (await urge(run, urged));
  const tells = asks ? isNew : !isNew && isQuiet;
  if (isNew) {
    const toldAt = tells ? now : null;
    if (!(await changeObservedRun(run, { lastWords, heardAt: now, toldAt })))
      return;
  } else if (tells) {
    const observed = didUrge ? { ...run, lastWords: urged } : run;
    if (!(await changeObservedRun(observed, { toldAt: now }))) return;
  }
  if (!tells) return;
  tellWorker(
    run,
    asks ? "Its worker asks you something where it runs." : QUIET_WORKER,
  );
}

/** The run's ID there is the one in our row. What the worker wrote last is never the owner's word. */
async function lookAtWorker(run: Run, now: Date): Promise<void> {
  if (!run.workerRun) return;
  const recent = now.getTime() - (run.heardAt ?? now).getTime() < LOOK_MS;
  if (run.workerTurn?.kind === "sending" && recent) return;
  const { userId, issueId } = run;
  const worker = await workersOf(userId).look(run.workerRun);
  const { state, lastMessage, backAt } = worker;
  if (state === "works" || state === "asks") {
    await hear(run, lastMessage ?? "", state === "asks", now);
  } else if (state === "done") {
    // It ended by itself and reported nothing, or what it asked there ran out.
    await handleCompletedTurn(run, worker, now);
  } else if (state === "failed") {
    // Only a reader's own report says what it found. One that broke off found nothing, and the next one reads.
    await end(run, run.reads ? "stopped" : "failed", now, {
      ...(lastMessage && { report: lastMessage }),
    });
  } else if (state === "out-of-usage") {
    // A model in the same pool with capacity can take the task over.
    const modelBackAt = backAt ?? new Date(now.getTime() + HOUR_MS);
    await end(run, "stopped", now, { modelBackAt });
  } else {
    // Somebody stopped it, and only the owner starts it again. After a reader, the next one reads.
    if (run.reads) await end(run, "stopped", now);
    else await stopAndWithdraw(run, now, () => putBack(userId, issueId));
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
  const asked = await askedOf(userId, request);
  if (asked?.workerRunId && asked.workerRunId !== run.id) return;
  const retry = asked?.retrySpecWithRun && asked.agentId === run.agentId;
  const delegated = await answerForWorker(userId, asked, run.agentId);
  const text = retry
    ? retrySpecWithRun(run.id)
    : answered(asked, request, delegated);
  if (!text || (await readPause(userId))) return;
  const waits = waitingFor(request);
  const sendingAt = new Date(Math.max(now.getTime(), Date.now()));
  const going = {
    state: "works",
    heardAt: sendingAt,
    toldAt: null,
    lastWords: sendingRequest(request),
    workerTurn: sendingAnswer(),
  } as const;
  if (!(await resumeInPlace(run, going))) {
    return;
  }
  const claimed = { ...run, ...going };
  const claim = { workerRun, lastWords: going.lastWords, heardAt: sendingAt };
  const release = async () => {
    if (await changeRun(run, RUN_STATES, { lastWords: null }, claim))
      lookSoon(userId);
  };
  try {
    if (asked) await keepWorkerReceipt(userId, request);
    const task = delegated
      ? await taskContext(run, (id) => findRun(userId, id))
      : "";
    if (
      !(await deliverAnswer(
        claimed,
        request,
        withApprovalContext(text, run, delegated, task, request),
      ))
    ) {
      const { heardAt, toldAt, workerTurn } = run;
      await changeRun(
        claimed,
        ["works"],
        { state: "asks", lastWords: waits, heardAt, toldAt, workerTurn },
        claim,
      );
      return;
    }
  } catch (error) {
    if (
      !(error instanceof MachineCordoned) &&
      error instanceof ToolError &&
      error.code !== "invalid_input" &&
      CLEAR_NO.includes(error.code)
    ) {
      // Its worker is gone for good. A failed try, and after a reader, the next one reads.
      const report = undeliveredApproval(asked, delegated);
      await end(claimed, run.reads ? "stopped" : "failed", now, {
        report,
        lastWords: null,
      });
      await release();
      return;
    } else if (!(error instanceof NotSure)) {
      // The next look writes it again. When nobody knows whether it arrived, twice would arrive twice.
      const heardAt = run.heardAt ?? run.startedAt ?? now;
      const since = Math.max(
        heardAt.getTime(),
        asked?.changedAt.getTime() ?? 0,
      );
      const tell =
        !(error instanceof MachineCordoned) &&
        run.toldAt === null &&
        now.getTime() - since >= HOUR_MS;
      const restored = await changeRun(
        claimed,
        ["works"],
        {
          state: "asks",
          lastWords: waits,
          heardAt,
          toldAt: tell ? now : run.toldAt,
          workerTurn: run.workerTurn,
        },
        claim,
      );
      if (restored && tell) {
        notify(userId, async () => ({
          reason: "question",
          context: run.task,
          from: "Tasks",
          title: `Task: ${run.task}`,
          text: "Its worker couldn't be told the approval outcome.",
          path: TASKS,
        }));
      }
      if (!restored) await release();
      if (!(error instanceof MachineCordoned)) throw error;
      return;
    }
  }
  try {
    if (asked) await keepWorkerReceipt(userId, request);
  } finally {
    await release();
  }
}

/**
 * Takes one task, leaves it waiting for its pool, or takes it out of the line
 * when it failed twice or another look has it.
 */
async function begin(
  userId: string,
  issue: PlanIssue,
  yes: Approved,
  picked: Picked,
  settings: Awaited<ReturnType<typeof readSettings>>,
  blockedJobs: Set<string>,
  inputs: () => Promise<SelectionInputs>,
  now: Date,
): Promise<"started" | "waiting" | "passed" | "released"> {
  const research = isResearch(yes.version);
  const before = (await endedRuns(userId, issue.id)).filter(
    (run) => isResearch(run.version) === research,
  );
  if (before.some((run) => isSending(run, now))) return "waiting";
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
    return "passed";
  }
  const id = randomUUID();
  const left = before.find(
    ({ pullRequest, report, question }) => pullRequest || report || question,
  );
  const answered =
    left?.version === yes.version && left.answer && left.question
      ? {
          question: left.question,
          answer: left.answer,
          answerAgent: left.answerAgent,
        }
      : {};
  let specs: Promise<string | undefined> | undefined;
  let inheritedPull: Promise<string | undefined> | undefined;
  let observed = issue;
  // If another look raises the labels while we choose, read Linear and choose once more.
  for (let pick = 0; pick < 2; pick++) {
    if (pick > 0) {
      const fresh = await readPickupIssue(userId, issue.id);
      if (
        !fresh ||
        !couldStart(fresh, yes.version) ||
        isBlocked(fresh) ||
        approvalVersion(fresh, yes.version) !== yes.version
      ) {
        return "passed";
      }
      observed = fresh;
    }
    const savedLabels = await rememberPickupLabels(
      userId,
      yes,
      (saved) => pickupLabels(observed, saved),
      (run, routing) =>
        run.routing !== null &&
        builderNeedsHandoff(
          run.model,
          run.routing,
          routing,
          modelPools(settings),
        ),
      endQuestions,
    );
    if (!savedLabels) return "passed";
    if (savedLabels.handoff) lookSoon(userId);
    const { labels } = savedLabels;
    if (!hasCurrentYes(observed, { ...yes, labels })) {
      if (pick === 0) continue;
      return "passed";
    }
    const { choice } = pickBuilder(
      settings,
      await inputs(),
      labels.routing,
      failed[0],
    );
    if (!choice) return "waiting";
    const pin = primaryOnly(observed);
    const job = dispatchKey(picked.repo, choice.model, pin);
    if (blockedJobs.has(job)) return "waiting";
    specs ??= noteOnSpecs(userId, picked.repo, id);
    if (!research)
      inheritedPull ??= earlierPullOf(userId, issue.id, picked.repo);
    const [note, pullRequest, origins] = await Promise.all([
      specs,
      inheritedPull,
      workerTasks(userId, [issue.id]),
    ]);
    const run = {
      ...{ userId, id, issueId: issue.id, task: issue.identifier },
      ...{ plan: picked.id, attempt: failed.length + 1, model: choice.model },
      primaryOnly: pin,
      previousEnvironment: before[0]
        ? destinationOf(before[0], "") || null
        : null,
      // The very text that the owner's yes was just compared with.
      text: textFor(
        observed,
        picked,
        id,
        pullRequest ? { ...left, stops: null, pullRequest } : left,
        note,
        labels.routing,
        yes.approvedBy,
        yes.retryBy,
        research,
      ),
      version: yes.version,
      addedBy: yes.addedByRunId ?? origins.get(issue.id) ?? null,
      ...answered,
      routing: { ...labels.routing, choice },
    };
    // The run is saved before anything starts, and Linear says no to a second taker.
    const reserved = await addTaskRun(
      userId,
      yes,
      labels,
      run,
      async (transaction) =>
        (await waitingAbout(userId, TASK_PAUSED, transaction, issue.id)).has(
          issue.id,
        ),
    );
    if (reserved === "changed") continue;
    if (reserved === "passed") return "passed";
    const startIssue = observed.state === "backlog" ? startBacklog : start;
    if (!(await startIssue(userId, issue.id))) {
      await removeRun(run);
      return "passed";
    }
    // Only a run that Linear knows of gets a worker.
    if (!(await changeRun(run, ["waits", "handoff"], { startedAt: now }))) {
      return "passed";
    }
    // It has its place, and the next look sends it again.
    const saved = { ...run, startedAt: now, toldAt: null };
    const place = await send(
      { ...saved, state: "waits" },
      picked.repo,
      now,
    ).catch((error) => {
      console.error(`The queue couldn't start a worker: ${codeOf(error)}`);
      return "holds";
    });
    if (place === "holds") return "started";
    const latest = await findRun(userId, id);
    if (latest && waitsForDestination(latest)) blockedJobs.add(job);
    return "released";
  }
  return "waiting";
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
  const { workers, toldLowAt, restsSince } = settings;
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
  if (hasMore) {
    const found = new Set(issues.map(({ id }) => id));
    const outside = [...yeses.values()].filter(
      (yes) =>
        yes.nowAt &&
        ids.includes(yes.plan) &&
        !found.has(yes.issueId) &&
        !busy.has(yes.issueId),
    );
    for (const yes of outside) {
      const issue = await readPickupIssue(userId, yes.issueId).catch(
        (error) => {
          console.warn("Couldn't read a task with priority.", codeOf(error));
          return null;
        },
      );
      if (issue) issues.push(issue);
    }
  }
  // The owner's yes stands for the text that the issue has now, and this read is the one that a worker gets.
  const held = await waitingAbout(userId, TASK_PAUSED);
  let line = issues.filter(
    (issue) =>
      couldStart(issue, yeses.get(issue.id)?.version) &&
      !busy.has(issue.id) &&
      !held.has(issue.id) &&
      !paused.has(issue.plan ?? "") &&
      hasCurrentYes(issue, yeses.get(issue.id)),
  );
  let current: Promise<SelectionInputs> | undefined;
  const inputs = () => (current ??= routingInputs(userId, now, settings));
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
          run.state === "handoff" ||
          (run.state === "waits" && !waitsForDestination(run)),
      ).length;
  if (
    free > 0 &&
    line.some((issue) => !isBlocked(issue)) &&
    !(await readPause(userId)) &&
    (await workersOf(userId).blockedMachines()).length === 0
  ) {
    const ready = line.filter(
      (issue) => !isBlocked(issue) && (!onlyPrimary || primaryOnly(issue)),
    );
    ready.sort(
      (one, other) =>
        (yeses.get(other.id)?.nowAt?.getTime() ?? 0) -
          (yeses.get(one.id)?.nowAt?.getTime() ?? 0) ||
        (primary ? Number(primaryOnly(other)) - Number(primaryOnly(one)) : 0),
    );
    for (const issue of ready) {
      if (free <= 0) break;
      const yes = yeses.get(issue.id);
      const picked = projects.find(({ id }) => id === issue.plan);
      if (!yes || !picked) continue;
      const result = await begin(
        userId,
        issue,
        yes,
        picked,
        settings,
        blockedJobs,
        inputs,
        now,
      );
      if (result === "started" || result === "passed") {
        line = line.filter(({ id }) => id !== issue.id);
      }
      if (result === "started") free--;
      // A refused start may have just updated the rate-limit record.
      if (result === "released" && current) {
        const previous = current;
        current = previous.then(async (data) => ({
          ...data,
          out: await modelsOut(userId, now),
        }));
      }
    }
  }
  if (onlyPrimary) return;
  // "The queue runs low": a place is free and nothing can start. Said once,
  // until it has been filled again, and only if something ran. A queue that's
  // low or has no model rests, whether anything ran or not: the net has
  // nothing to look for then.
  const isLow = free > 0 && blockedJobs.size === 0 && line.every(isBlocked);
  const rests =
    isLow ||
    Object.values(modelPools(settings)).every((pool) => pool.length === 0);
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
    reason: "question",
    from: "Tasks",
    title: "Tasks",
    text: "The queue runs low.",
    path: TASKS,
  }));
}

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
      if (isSending(listed, now)) continue;
      if (
        listed.agentId &&
        (listed.state === "works" || listed.state === "asks")
      ) {
        await recoverWorkerApprovals(userId, listed.agentId);
      }
      const repo = projects.find(({ id }) => id === listed.plan)?.repo;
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
      if (listed.state === "handoff") {
        await releaseHandoff(listed, now);
        continue;
      }
      const unreviewed = unreviewedReportOf(listed);
      if (unreviewed) {
        await end(listed, unreviewed, now);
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
      if (listed.reads) {
        // Retire any active reader from before workers took over merges.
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
        if (listed.state === "asks") await clearOldUpdate(listed, now);
        continue;
      }
      const run = listed;
      if (run.state === "works") await lookAtWorker(run, now);
      if (run.state === "asks") await clearOldUpdate(run, now);
      const request = requestOf(run);
      if (request !== undefined) await lookAtRequest(run, request, now);
      if (run.state === "landing") await lookAtLanding(run, now);
      if (run.state === "merged") await lookAtMain(run, now);
      if (run.state === "reverting") await lookAtRevert(run, now);
      if (run.state === "read" || run.state === "merging") {
        await lookAtPull(run, now);
      }
      if (run.state !== "waits") continue;
      if (run.startedAt) {
        if (!run.routing) {
          // An older reservation may have launched before its reply was lost.
          // Recover it only for cleanup, then let pickup read the current labels.
          if (
            await changeRun(run, ["waits"], {
              state: "handoff",
              heardAt: run.heardAt ?? run.startedAt,
              toldAt: null,
            })
          )
            await releaseHandoff(run, now);
        } else if (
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
  for (const drain of drains.manual.values()) {
    if (!progressOf(drain).zero) await observeDrain(drain, drains);
  }
}

/** Take the first inventory for the caller. Continue without holding its
 * connection open. The queue clock recovers an interrupted observation. */
export async function followDrain(drain: Drain) {
  const { userId, environment } = drain;
  const until = Date.now() + patience.stayMs;
  const read = async () => {
    const drains = await drainsOf(userId);
    const active = drains.manual.get(environment);
    if (active?.id !== drain.id) return;
    return (
      (await observeDrain(active, drains)) ??
      (await currentDrains(userId)).find((row) => row.id === drain.id)
    );
  };
  const first = await read();
  const follow = async () => {
    await jobIsDue(queueJob.name, await queueJob.due(new Date()));
    let last = first;
    while (
      last &&
      !progressOf(last).zero &&
      !progressOf(last).timedOut &&
      Date.now() + patience.everyMs < until
    ) {
      await sleep(patience.everyMs);
      last = await read();
    }
  };
  waitUntil(
    follow().catch((error) =>
      console.error(`Could not check machine drain: ${codeOf(error)}`),
    ),
  );
  return first;
}

/** The owners that the net looks at: where something could happen by itself. A queue that's paused or low starts nothing. */
async function ownersDue(): Promise<string[]> {
  const waiting = await ownersWithAYes(false);
  const paused = await Promise.all(waiting.map(readPause));
  const going = waiting.filter((_, index) => paused[index] === undefined);
  const draining = (await currentDrains())
    .filter((drain) => !progressOf(drain).zero)
    .map((drain) => drain.userId);
  return [...new Set([...(await ownersWithRuns()), ...going, ...draining])];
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
