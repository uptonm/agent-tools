import { ToolError } from "@agent-tools/internal";
import { type AgentIdentity, agentIdentities } from "../db/agent-profiles";
import { destinationOf } from "../db/fleet";
import { readPause } from "../db/pause";
import {
  type Approved,
  changeSettings,
  type Done,
  doneByPlan,
  endPauses,
  failedTries,
  findRun,
  leavePlan,
  listRuns,
  type ModelChoice,
  openBuilders,
  type Picked,
  type PoolName,
  type Run,
  type RunState,
  readSettings,
  saveSettings,
  stopTaskRun,
} from "../db/queue";
import { sessionLinks } from "../db/task-sessions";
import { waitingAbout } from "../decisions/ask";
import { workerPlaces } from "../machines/worker-machines";
import { traceOf } from "../server/trace";
import { workersOf } from "../workers";
import { refuseOff, repoPath, reposOff } from "./github";
import {
  labelChips,
  linearLabelsOf,
  pickupLabels,
  type TaskLabelChips,
} from "./labels";
import {
  allOpenPlanIssues,
  findProjects,
  ownerProjects,
  type PlanIssue,
  putBack,
} from "./linear";
import { lookSoon } from "./look";
import { dispatchLine } from "./order";
import {
  changePool,
  DEFAULT_POOLS,
  type PoolChange,
  poolProblem,
  SEED_MODELS,
} from "./pools";
import {
  pickBuilder,
  pickReader,
  routingInputs,
  routingOfRun,
} from "./routing";
import {
  end,
  endRequests,
  MOST_TRIES,
  OPEN,
  ownersMerge,
  pausedPlans,
  SETTLING,
  TASK_PAUSED,
} from "./runs";
import type { SelectionInputs, WaitingForModel } from "./selection";
import {
  approvalVersion,
  couldStart,
  hasCurrentYes,
  isBlocked,
  isIdea,
  isTooLong,
  needsApproval,
} from "./text";

/**
 * Where a task stands. The first six are of its run: `starts` has its place
 * and no worker yet, `asks` waits for the owner's answer, `read` for a second
 * reader, `merging` for its pull request's checks, and `merged` for the main
 * branch's. `your merge` waits for the owner to merge its pull request
 * themselves, because it touches `.github` or a worker added the task.
 * `no yes` could start, and waits for the owner's yes to the text that it has
 * now. `failed twice` waits for them too: try again, or
 * leave it. `too long` can't get a yes: its text is longer than the owner's
 * page shows. `not ready` isn't the queue's: it's an idea, somebody has it,
 * or Linear doesn't have it as ready.
 */
export type Standing =
  | "starts"
  | "cordoned"
  | "retrying"
  | "checkpoint"
  | "works"
  | "handoff"
  | "asks"
  | ("read" | "merging" | "merged" | "your merge")
  | "in line"
  | "waiting for model"
  | "paused"
  | "blocked"
  | "no yes"
  | "failed twice"
  | "too long"
  | "not ready";

export function taskStanding(
  issue: PlanIssue,
  yes: Approved | undefined,
  run: Run | undefined,
  held: boolean,
  failures: number,
): Standing {
  const stands = run && standOf(run);
  if (stands) return stands;
  if (held) return "paused";
  if (isTooLong(issue)) return "too long";
  if (!couldStart(issue, yes?.version)) return "not ready";
  if (!hasCurrentYes(issue, yes)) return "no yes";
  if (failures >= MOST_TRIES) return "failed twice";
  return isBlocked(issue) ? "blocked" : "in line";
}

export interface TaskLine {
  /** Linear's stable issue ID, used only on the owner's page. */
  readonly issueId: string;
  /** Linear's name for it, such as ENG-12. */
  readonly task: string;
  /** Its title in Linear, which anybody there may have written. */
  readonly title: string;
  readonly url: string;
  /** Whether the owner's own yes stands for the text that it has now. Without it, the title can be any agent's words. */
  readonly isApproved: boolean;
  readonly is: Standing;
  /** The owner's plan review includes this exact text even if an old run is still visible. */
  readonly needsApproval?: boolean;
  /** The tasks that have to be done first. */
  readonly after: readonly string[];
  readonly waitingForMachine?: boolean;
  /** Zero-based position across all picked projects. */
  readonly queueOrder: number;
  readonly cordonedMachines?: readonly string[];
  readonly labels: TaskLabelChips;
  readonly kind: "Task" | "Idea";
  readonly waitingForModel?: WaitingForModel;
  readonly builder?: ModelChoice;
  readonly reviewer?: ModelChoice;
}

export interface PlanLine extends Picked {
  /** Whether the owner switched its repo off. Then the queue starts no work there. */
  readonly isRepoOff: boolean;
  readonly tasks: readonly TaskLine[];
}

async function planLines(
  userId: string,
  sharedInputs?: Promise<SelectionInputs>,
) {
  const settings = await readSettings(userId);
  const { projects } = settings;
  const now = new Date();
  const [isOff, snapshot, runs, failed, busy, held] = await Promise.all([
    reposOff(userId),
    dispatchLine(userId, settings),
    listRuns(userId, new Date(now.getTime() - SHOWN_MS)),
    failedTries(userId),
    openBuilders(userId),
    waitingAbout(userId, TASK_PAUSED),
  ]);
  if (!snapshot)
    throw new ToolError("upstream", "The queue changed. Read it again.");
  const { issues, yeses } = snapshot;
  // A task stands where its own run does, and never where that run's reader does.
  const own = runs.filter(({ reads, endedAt }) => !reads && endedAt === null);
  const running = new Map(own.map((run) => [run.issueId, run]));
  const latestBuilders = new Map(
    runs.filter(({ reads }) => !reads).map((run) => [run.issueId, run]),
  );
  const readers = new Map(
    runs.flatMap((run) => (run.reads ? [[run.reads, run] as const] : [])),
  );
  const lines = issues.map((issue, index) => ({
    issue,
    queueOrder: index,
    is: taskStanding(
      issue,
      yeses.get(issue.id),
      running.get(issue.id),
      held.has(issue.id),
      failed.get(issue.id) ?? 0,
    ),
  }));
  const canWait = lines.some(({ is }) => is === "in line" || is === "read");
  const inputs = canWait
    ? await (sharedInputs ?? routingInputs(userId, now, settings))
    : undefined;
  const plans: PlanLine[] = projects.map((picked) => ({
    ...{ ...picked, isRepoOff: isOff(picked.repo) },
    tasks: lines
      .filter(({ issue }) => issue.plan === picked.id)
      .map(({ issue, queueOrder, is }) => {
        const yes = yeses.get(issue.id);
        const sameText = yes?.version === approvalVersion(issue, yes?.version);
        const isApproved = yes?.addedByRunId === null && sameText;
        const run = running.get(issue.id);
        const author = run ?? latestBuilders.get(issue.id);
        const reader = author && readers.get(author.id);
        const routing = run
          ? routingOfRun(run)
          : pickupLabels(issue, sameText ? yes.labels : null).routing;
        const waitingForModel =
          inputs && !isOff(picked.repo)
            ? is === "in line"
              ? pickBuilder(settings, inputs, routing).waiting
              : is === "read" && run && (!reader || reader.endedAt !== null)
                ? pickReader(settings, inputs, run).waiting
                : undefined
            : undefined;
        const builder = author?.routing?.choice;
        const reviewer = reader?.routing?.choice;
        return {
          issueId: issue.id,
          ...{ task: issue.identifier, title: issue.title, url: issue.url },
          ...{
            isApproved,
            is: waitingForModel ? "waiting for model" : is,
            after: issue.waitsFor,
          },
          ...(is === "cordoned" &&
            run?.cordonedMachines && {
              cordonedMachines: run.cordonedMachines,
            }),
          needsApproval: needsApproval(issue, yes, busy),
          queueOrder,
          ...(is === "in line" &&
            !waitingForModel &&
            settings.skipped?.[issue.id] === "machine" && {
              waitingForMachine: true,
            }),
          labels: labelChips(linearLabelsOf(issue), routing),
          kind: isIdea(issue) ? "Idea" : "Task",
          ...(waitingForModel && { waitingForModel }),
          ...(builder && { builder }),
          ...(reviewer && { reviewer }),
        };
      }),
  }));
  return plans;
}

/** The picked projects in full, with positions shared across plans. */
export const plansOf = (userId: string) => planLines(userId);

/**
 * The same for an agent. It gets a title and its link, which has the title in
 * it, only where the owner's own yes stands for that text. Any other title is
 * somebody's words that nobody approved, also one that a worker added.
 */
export const plansForAgents = async (userId: string) =>
  (await planLines(userId)).map((plan) => ({
    ...plan,
    tasks: plan.tasks.map(
      ({
        isApproved,
        title,
        url,
        task,
        is,
        after,
        queueOrder,
        waitingForMachine,
      }) => ({
        position: queueOrder + 1,
        ...(waitingForMachine && { waitingForMachine }),
        task,
        is,
        after,
        ...(isApproved && { title, url }),
      }),
    ),
  }));

/** A run on the page. Its ID is our own: what the runner calls it never leaves the queue. */
export interface RunLine {
  readonly id: string;
  readonly issueId?: string;
  readonly task: string;
  readonly state:
    | (
        | "starts"
        | "cordoned"
        | "retrying"
        | "works"
        | "asks"
        | "checkpoint"
        | "handoff"
      )
    | ("read" | "merging" | "merged" | "your merge");
  /** Whether it reads another run's pull request. */
  readonly machine?: string;
  readonly afterCheckpoint?: "requeue" | "dequeue";
  readonly isReader: boolean;
  readonly model: string;
  readonly agent?: AgentIdentity;
  readonly since: Date;
  readonly cordonedMachines?: readonly string[];
  readonly holdsPlace?: boolean;
  readonly update?: string;
  readonly isQuiet?: boolean;
  readonly sessionHref?: string | null;
}

/** Where a run stands that isn't over, as the page says it. */
export function standOf(run: Run): RunLine["state"] | undefined {
  const { state, lastWords } = run;
  if (state === "waits") {
    if (run.startDeferred) return "retrying";
    return run.cordonedMachines === null ? "starts" : "cordoned";
  }
  if (state === "reported") return "works";
  // It's on the main branch, or about to be, until the revert is.
  if (state === "landing" || state === "reverting") return "merged";
  const isTheirs = state === "merging" && lastWords === ownersMerge(run);
  if (isTheirs) return "your merge";
  return state === "done" || state === "failed" || state === "stopped"
    ? undefined
    : state;
}

/** A plan that's finished and has left the queue, as the Tasks page still shows it for a while. */
export interface FinishedPlan {
  readonly id: string;
  /** Linear's name for the project now, which anybody there may have written. */
  readonly name: string;
  /** Its page in Linear. */
  readonly url: string;
  /** How many tasks the queue did of it. */
  readonly tasks: number;
  /** When the last one was done. */
  readonly doneAt: Date;
}

/** A finished plan is shown for this long. */
const SHOWN_MS = 7 * 24 * 3_600_000;

/**
 * The plans that are finished and not in the queue, the last one first: the
 * queue did a task of each in the last seven days, and Linear has no open
 * issue of it now. Nothing is saved for this. So one that the owner took out
 * when all of it was done is here too, and one that got new tasks since is
 * not. Throws when Linear can't be read.
 */
export async function finishedPlans(
  userId: string,
  picked: readonly Picked[],
  done: ReadonlyMap<string, Done>,
  now: Date,
): Promise<FinishedPlan[]> {
  const ids = [...done]
    .filter(
      ([id, { lastAt }]) =>
        now.getTime() - lastAt.getTime() < SHOWN_MS &&
        !picked.some((one) => one.id === id),
    )
    .map(([id]) => id);
  if (ids.length === 0) return [];
  const [projects, issues] = await Promise.all([
    findProjects(userId, ids),
    allOpenPlanIssues(userId, ids),
  ]);
  return projects
    .filter(({ id }) => !issues.some(({ plan }) => plan === id))
    .flatMap(({ id, name, url }) => {
      const its = done.get(id);
      return its
        ? [{ id, name, url, tasks: its.tasks, doneAt: its.lastAt }]
        : [];
    })
    .toSorted((one, other) => other.doneAt.getTime() - one.doneAt.getTime());
}

/** What the Tasks page shows. Each part that couldn't be read is left out, and the rest stands. */
export async function overview(userId: string) {
  const settings = await readSettings(userId);
  const now = new Date();
  const orNothing = <Value>(read: Promise<Value>) =>
    read.catch(() => undefined);
  const done = await doneByPlan(userId);
  const runRead = listRuns(userId, now);
  const inputs = runRead.then((runs) =>
    routingInputs(userId, now, settings, [
      ...SEED_MODELS.map(({ id }) => id),
      ...new Set(runs.map(({ model }) => model)),
    ]),
  );
  const [
    isPaused,
    planRead,
    selection,
    runs,
    finished,
    cordonedMachines,
    heldPlans,
    capacityByMachine,
  ] = await Promise.all([
    readPause(userId).then((since) => since !== undefined),
    planLines(userId, inputs).catch((error) => {
      console.warn("Could not read the dispatch order.", traceOf(error));
      return undefined;
    }),
    inputs,
    runRead,
    orNothing(finishedPlans(userId, settings.projects, done, now)),
    orNothing(workersOf(userId).blockedMachines()),
    pausedPlans(userId),
    workerPlaces(userId),
  ]);
  const [identities, sessions] = await Promise.all([
    agentIdentities(
      userId,
      runs.map(({ agentId }) => agentId),
    ),
    sessionLinks(
      userId,
      runs.map(({ id }) => id),
    ),
  ]);
  const stoppable = runs.flatMap((run): RunLine[] => {
    const { id, issueId, task, model, createdAt: since } = run;
    const agent = identities.get(run.agentId ?? "");
    const state = standOf(run);
    if (state === undefined) return [];
    const isUpdate =
      run.workerTurn?.kind === "watching" ||
      run.workerTurn?.kind === "quiet" ||
      run.workerTurn?.kind === "reminded";
    return [
      {
        id,
        issueId,
        task,
        state,
        sessionHref: sessions.byRun.get(id) ?? null,
        machine: run.workerRun?.includes("/")
          ? destinationOf(run, "")
          : (run.startEnvironment ?? undefined),
        ...(run.afterCheckpoint && { afterCheckpoint: run.afterCheckpoint }),
        isReader: run.reads !== null,
        model,
        ...(agent && { agent }),
        since,
        ...(state === "cordoned" &&
          run.cordonedMachines && {
            cordonedMachines: run.cordonedMachines,
            holdsPlace:
              run.startEnvironment !== null || run.pendingLaunches !== 0,
          }),
        ...(state === "works" &&
          isUpdate &&
          run.report && { update: run.report }),
        ...(state === "works" &&
          run.workerTurn?.kind === "quiet" &&
          run.toldAt !== null && { isQuiet: true }),
      },
    ];
  });
  return {
    ...{
      settings,
      isPaused,
      plans: planRead,
      models: selection.available,
      runs: stoppable,
    },

    finishedUnavailable: finished === undefined,
    heldPlans,
    cordonedMachines: cordonedMachines ?? [],
    capacityByMachine: capacityByMachine.filter(
      ({ capacity }) => capacity !== undefined,
    ),
    /** The models that are out of usage, each with when it has some again. */
    out: selection.out,
    selection,
    /** How many tasks of each picked project are done. */
    done: new Map(
      [...done].map(([plan, { tasks }]) => [plan, tasks]),
    ) as ReadonlyMap<string, number>,
    /** The plans that are finished and left the queue in the last days. */
    finished: finished ?? [],
  };
}

export type Overview = Awaited<ReturnType<typeof overview>>;

/** What taking a plan out ends. */
const NO_WORKER: readonly RunState[] = [
  "waits",
  "read",
  "merging",
  "checkpoint",
];

/** What Stop ends. A merge that's noted or made is the queue's to finish. */
const STOPPABLE = OPEN.filter(
  (state) => state !== "handoff" && !SETTLING.includes(state),
);

/**
 * The owner stops a run. Which worker that is, comes from our own row, and
 * never from the page. The task then only starts again with a new yes. A
 * reader's stop is the task's: its author's run ends too. From the note of
 * its merge on, a run isn't stopped: it would be on the main branch with
 * nobody watching its checks.
 */
export async function stopRun(userId: string, id: string): Promise<void> {
  const run = await findRun(userId, id);
  if (!run || run.endedAt !== null) return;
  await stopOpenRun(run, STOPPABLE, new Date());
}

async function stopOpenRun(run: Run, from: readonly RunState[], now: Date) {
  const needsCleanup = await stopTaskRun(
    run,
    now,
    from,
    async (author, reader, handoff) => {
      const workers = workersOf(run.userId);
      // When this fails, nobody knows. The next look sees whether it still runs.
      if (reader?.workerRun) await workers.stop(reader.workerRun);
      if (handoff) return;
      if (author.workerRun) await workers.stop(author.workerRun);
      await putBack(run.userId, author.issueId);
    },
  );
  if (needsCleanup) lookSoon(run.userId);
}

/**
 * What the owner sets. Each changes what's saved at that moment, and only its
 * own project or model: a page can be older than that, and two presses can
 * come at once.
 */
export const set = {
  async workers(userId: string, workers: number) {
    await saveSettings(userId, { workers });
    lookSoon(userId);
  },

  async activatePools(userId: string) {
    await changeSettings(userId, ({ pools }) =>
      pools ? {} : { pools: DEFAULT_POOLS },
    );
    lookSoon(userId);
  },

  async pool(
    userId: string,
    pool: PoolName,
    change: PoolChange | { kind: "reset" } | { kind: "first"; model: string },
    workers?: number,
  ) {
    if (
      change.kind === "add" ||
      change.kind === "effort" ||
      change.kind === "replace"
    ) {
      const wanted =
        change.kind === "replace" ? change.withModel : change.model;
      const offered = await workersOf(userId).models([wanted]);
      const model = offered.find(({ id }) => id === wanted);
      if (!model) {
        throw new ToolError(
          "invalid_input",
          "T3 Code doesn't offer that model right now.",
        );
      }
      const { efforts } = model;
      if (
        !efforts.includes(change.effort) &&
        (efforts.length > 0 || change.effort !== "")
      ) {
        throw new ToolError("invalid_input", "That model has no such effort.");
      }
    }
    await changeSettings(userId, (saved) => {
      const pools = saved.pools ?? DEFAULT_POOLS;
      const current = pools[pool];
      if (
        change.kind === "first" &&
        !current.some((entry) => entry.model === change.model)
      )
        throw new ToolError("invalid_input", "Choose a model in this pool.");
      const members =
        change.kind === "first"
          ? current
              .slice()
              .sort(
                (a, b) =>
                  Number(b.model === change.model) -
                  Number(a.model === change.model),
              )
          : change.kind === "reset"
            ? DEFAULT_POOLS[pool]
            : changePool(pools[pool], change);
      const problem = poolProblem(pool, members);
      if (problem) throw new ToolError("invalid_input", problem);
      return {
        ...(workers !== undefined && { workers }),
        ...(members !== pools[pool] && {
          pools: { ...pools, [pool]: members },
        }),
      };
    });
    lookSoon(userId);
  },

  /** The repo is said once for each project: its workers start there, and its pull requests count only there. */
  async pick(userId: string, id: string, repo: string) {
    const name = (await ownerProjects(userId)).find(
      (one) => one.id === id,
    )?.name;
    const path = repoPath(repo);
    if (name === undefined || !path) {
      throw new ToolError(
        "invalid_input",
        "Pick a project, and say its repo as owner/name.",
      );
    }
    const picked = { id, name, repo: `github.com/${path}` };
    await refuseOff(userId, picked.repo);
    await changeSettings(userId, ({ projects }) => ({
      projects: [...projects.filter((other) => other.id !== id), picked],
    }));
    // What an agent asked for it is no question any more: they set it up themselves.
    await endRequests(userId, id);
  },

  /**
   * Picked again, nothing of it starts without a new yes. Its runs that have
   * no worker end here, including ones waiting for an owner merge. Those that work go on, and
   * after a merge the main branch is still watched. What waits in Approvals
   * about starting it ends, also a request with a repo, which would otherwise
   * offer to put it back. A yes that's being carried out still goes on.
   */
  async unpick(userId: string, id: string) {
    await leavePlan(userId, id);
    await endRequests(userId, id);
    const now = new Date();
    // Its request in Approvals shows nothing after this, and ends.
    await endPauses(userId, id, now);
    for (const run of await listRuns(userId, now)) {
      if (run.plan === id && NO_WORKER.includes(run.state)) {
        // From any of them: a look can move it from one to the next meanwhile.
        if (run.reads) await end(run, "stopped", now, {}, NO_WORKER);
        else await stopOpenRun(run, NO_WORKER, now);
      }
    }
  },
};
