import { ToolError } from "@agent-tools/internal";
import { readPause } from "../db/pause";
import {
  approvals,
  failedTries,
  findRun,
  listRuns,
  type Picked,
  type Run,
  type RunState,
  readSettings,
  saveSettings,
  takeBack,
  takeBackPlan,
} from "../db/queue";
import { workersOf } from "../workers";
import { listIssues, listProjects } from "./linear";
import { lookSoon } from "./look";
import { end, MOST_TRIES, OPEN, ownersMerge, SETTLING } from "./runs";
import { couldStart, isBlocked, isTooLong, versionOf } from "./text";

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
  | "works"
  | "asks"
  | ("read" | "merging" | "merged" | "your merge")
  | "in line"
  | "blocked"
  | "no yes"
  | "failed twice"
  | "too long"
  | "not ready";

export interface TaskLine {
  /** Linear's name for it, such as ENG-12. */
  readonly task: string;
  /** Its title in Linear, which anybody there may have written. */
  readonly title: string;
  readonly url: string;
  /** Whether the owner's own yes stands for the text that it has now. Without it, the title can be any agent's words. */
  readonly isApproved: boolean;
  readonly is: Standing;
  /** The tasks that have to be done first. */
  readonly after: readonly string[];
}

export interface PlanLine extends Picked {
  readonly tasks: readonly TaskLine[];
}

/** The picked projects with their open tasks, in the queue's order. Throws when Linear can't be read. */
export async function plansOf(userId: string): Promise<PlanLine[]> {
  const { projects } = await readSettings(userId);
  const ids = projects.map(({ id }) => id);
  const [issues, yeses, runs, failed] = await Promise.all([
    listIssues(userId, ids),
    approvals(userId),
    listRuns(userId, new Date()),
    failedTries(userId),
  ]);
  // A task stands where its own run does, and never where that run's reader does.
  const own = runs.filter(({ reads }) => !reads);
  const running = new Map(own.map((run) => [run.issueId, standOf(run)]));
  const standingOf = (issue: (typeof issues)[number]): Standing => {
    const stands = running.get(issue.id);
    if (stands) return stands;
    if (isTooLong(issue)) return "too long";
    if (!couldStart(issue)) return "not ready";
    if (yeses.get(issue.id)?.version !== versionOf(issue)) return "no yes";
    if ((failed.get(issue.id) ?? 0) >= MOST_TRIES) return "failed twice";
    return isBlocked(issue) ? "blocked" : "in line";
  };
  return projects.map((picked) => ({
    ...picked,
    tasks: issues
      .filter(({ plan }) => plan === picked.id)
      .map((issue) => {
        const yes = yeses.get(issue.id);
        const isApproved =
          yes?.addedByRunId === null && yes.version === versionOf(issue);
        return {
          ...{ task: issue.identifier, title: issue.title, url: issue.url },
          ...{ isApproved, is: standingOf(issue), after: issue.waitsFor },
        };
      }),
  }));
}

/**
 * The same for an agent. It gets a title and its link, which has the title in
 * it, only where the owner's own yes stands for that text. Any other title is
 * somebody's words that nobody approved, also one that a worker added.
 */
export const plansForAgents = async (userId: string) =>
  (await plansOf(userId)).map((plan) => ({
    ...plan,
    tasks: plan.tasks.map(({ isApproved, title, url, ...rest }) =>
      isApproved ? { ...rest, title, url } : rest,
    ),
  }));

/** A run on the page. Its ID is our own: what the runner calls it never leaves the queue. */
export interface RunLine {
  readonly id: string;
  readonly task: string;
  readonly state:
    | ("starts" | "works" | "asks")
    | ("read" | "merging" | "merged" | "your merge");
  /** Whether it reads another run's pull request. */
  readonly isReader: boolean;
  readonly model: string;
  readonly since: Date;
}

/** Where a run stands that isn't over, as the page says it. */
function standOf(run: Run): RunLine["state"] | undefined {
  const { state, lastWords, commit } = run;
  if (state === "waits") return "starts";
  // It's on the main branch, or about to be, until the revert is.
  if (state === "landing" || state === "reverting") return "merged";
  const isTheirs = state === "merging" && lastWords === ownersMerge(commit);
  if (isTheirs) return "your merge";
  return state === "done" || state === "failed" || state === "stopped"
    ? undefined
    : state;
}

/** What the Tasks page shows. Each part that couldn't be read is left out, and the rest stands. */
export async function overview(userId: string) {
  const settings = await readSettings(userId);
  const orNothing = <Value>(read: Promise<Value>) =>
    read.catch(() => undefined);
  const [isPaused, plans, models, projects, runs] = await Promise.all([
    readPause(userId).then((since) => since !== undefined),
    orNothing(plansOf(userId)),
    orNothing(workersOf(userId).models()),
    orNothing(listProjects(userId)),
    listRuns(userId, new Date()),
  ]);
  const stoppable = runs.flatMap((run): RunLine[] => {
    const { id, task, model, createdAt: since } = run;
    const state = standOf(run);
    return state === undefined
      ? []
      : [{ id, task, state, isReader: run.reads !== null, model, since }];
  });
  return { settings, isPaused, plans, models, projects, runs: stoppable };
}

export type Overview = Awaited<ReturnType<typeof overview>>;

/** What taking a plan out ends. */
const NO_WORKER: readonly RunState[] = ["waits", "read", "merging"];

/** What Stop ends. A merge that's noted or made is the queue's to finish. */
const STOPPABLE = OPEN.filter((state) => !SETTLING.includes(state));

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
  if (!STOPPABLE.includes(run.state)) return;
  // When this fails, nobody knows. The next look sees whether it still runs.
  if (run.workerRun) await workersOf(userId).stop(run.workerRun);
  await takeBack(userId, run.issueId);
  await end(run, "stopped", new Date(), {}, STOPPABLE);
  const author = run.reads && (await findRun(userId, run.reads));
  if (author) await end(author, "stopped", new Date(), {}, STOPPABLE);
}

const REPO =
  /^(?:https:\/\/)?(?:github\.com\/)?([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/;

/** What the owner sets. Each reads what's there first, so only their own project or model changes. */
export const set = {
  async workers(userId: string, workers: number) {
    await saveSettings(userId, { workers });
  },

  /** The repo is said once for each project: its workers start there, and its pull requests count only there. */
  async pick(userId: string, id: string, repo: string) {
    const name = (await listProjects(userId)).find(
      (one) => one.id === id,
    )?.name;
    const [, path] = repo.trim().match(REPO) ?? [];
    if (name === undefined || !path) {
      throw new ToolError(
        "invalid_input",
        "Pick a project, and say its repo as owner/name.",
      );
    }
    const { projects } = await readSettings(userId);
    const others = projects.filter((picked) => picked.id !== id);
    const picked = { id, name, repo: `github.com/${path}` };
    await saveSettings(userId, { projects: [...others, picked] });
  },

  /**
   * Picked again, nothing of it starts without a new yes. Its runs that have
   * no worker end here, also those that wait for a reader or a merge: the
   * queue merges nothing for a plan that's gone. Those that work go on, and
   * after a merge the main branch is still watched.
   */
  async unpick(userId: string, id: string) {
    const { projects } = await readSettings(userId);
    await saveSettings(userId, {
      projects: projects.filter((picked) => picked.id !== id),
    });
    await takeBackPlan(userId, id);
    const now = new Date();
    for (const run of await listRuns(userId, now)) {
      if (run.plan === id && NO_WORKER.includes(run.state)) {
        // From any of them: a look can move it from one to the next meanwhile.
        await end(run, "stopped", now, {}, NO_WORKER);
      }
    }
  },

  /** Puts a model last in the order, or takes it out. */
  async model(userId: string, id: string, isIn: boolean) {
    const offered = await workersOf(userId).models();
    if (isIn && !offered.some((model) => model.id === id)) {
      throw new ToolError("invalid_input", "No worker can run on that model.");
    }
    const { models } = await readSettings(userId);
    const others = models.filter((model) => model !== id);
    await saveSettings(userId, { models: isIn ? [...others, id] : others });
    // Without a model the queue rested, and the net didn't look.
    if (isIn) lookSoon(userId);
  },

  /** How hard a model of the order thinks, from its next start on. */
  async effort(userId: string, id: string, effort: string) {
    const offered = await workersOf(userId).models();
    const { models, efforts } = await readSettings(userId);
    const model = offered.find((model) => model.id === id);
    if (!models.includes(id) || !model?.efforts.includes(effort)) {
      throw new ToolError("invalid_input", "That model has no such effort.");
    }
    await saveSettings(userId, { efforts: { ...efforts, [id]: effort } });
  },
};
