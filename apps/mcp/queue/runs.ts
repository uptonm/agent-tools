import { readPause } from "../db/pause";
import {
  changeRunWith,
  endRun,
  failUnsentStart,
  findRun,
  type Run,
  type RunChange,
  type RunRead,
  type RunState,
  stopping,
  stopReservedReader,
  stopUnsentReader,
  type Transaction,
  withWorkingRun,
} from "../db/queue";
import { askIn, withdraw, withdrawFrom, withdrawTo } from "../decisions/ask";
import { notify } from "../notify/notify";
import { workersOf } from "../workers";
import { complete, putBack, researchFindings } from "./linear";
import { isResearch, stamp, withWords } from "./text";

/** Deliver only while this worker can still go on. */
export const writeWorker = (
  run: Pick<Run, "userId" | "id" | "workerRun">,
  text: string,
) => withWorkingRun(run, (worker) => workersOf(run.userId).write(worker, text));

/** Steer only the same active turn. Resolve worker credentials before
 * acquiring the dispatch lock, as for checkpoint requests. */
export async function steerWorker(
  run: Pick<Run, "userId" | "id" | "agentId" | "workerTurn"> & {
    workerRun: string;
  },
  message: string,
  requestId: string,
) {
  const workers = workersOf(run.userId);
  if (!workers.steer) return false;
  await workers.steer(run.workerRun, message, requestId, async (send) => {
    const delivered = await withWorkingRun(
      run,
      async () => {
        await send();
        return true;
      },
      "works",
      run,
      true,
    );
    if (!delivered)
      throw new Error("The originating worker is no longer active.");
  });
  return true;
}

/** Their entries in `decision-kinds.ts`. */
export const TASK_PAUSED = "task-paused";
export const START_PLAN = "start-plan";
export const RUN_ASKS = "run-asks";
export const WORKER_UPDATE = "worker-update";
export const FAILED_TWICE = "task-failed-twice";
export const READ_TWICE = "read-twice";
export const PLAN_PAUSED = "plan-paused";
export const MERGE_YOURSELF = "merge-yourself";

/**
 * What a request to start is about: the project by Linear's ID. For one that
 * isn't in the queue, the repo that the agent named comes after a space, as
 * our App has it. Nothing of that is in the owner's settings before their yes.
 */
export const aboutPlan = (id: string, repo?: string) =>
  repo === undefined ? id : `${id} ${repo}`;

/**
 * Ends what waits in Approvals about starting this project, with a repo and
 * without. The owner picked it or took it out themselves, or it left the
 * queue because it's finished, so none of those is the question any more. An
 * answer that's being carried out goes on.
 */
export async function endRequests(userId: string, id: string) {
  await withdraw(userId, START_PLAN, id);
  await withdrawFrom(userId, START_PLAN, aboutPlan(id, ""));
}

/**
 * Ends what waits in Approvals about putting a project into the queue with
 * this repo, such as `acme/web`, which the owner just switched off. It ends
 * right then and not at the next look, or one that nobody looked at would come
 * back with the repo. A plan that's in the queue keeps its request: that repo
 * is the owner's own pick, and the page says that it's off.
 */
export const endRequestsIn = (userId: string, repo: string) =>
  withdrawTo(userId, START_PLAN, aboutPlan("", `github.com/${repo}`));

/** What a run that waits for the owner's own merge has in `lastWords`: for that commit, and for no other. */
export const ownersMerge = (run: Pick<Run, "commit" | "lastWords">) =>
  withWords(run, stamp(MERGE_YOURSELF, run.commit));

/** Whose words a run puts to the owner, in `lastWords`: its own, or those of two readers. Its kind in Approvals. */
type Asks = typeof RUN_ASKS | typeof READ_TWICE;

/**
 * Puts words in front of the owner, in Approvals. The run waits for no request
 * any more: every change to `asks` says what it waits for. What's said last
 * replaces what waited before, and always gets an entry of its own. A page that
 * still looks at the old one may be ending that at this moment, and would take
 * the new words with it. The run and its entry change in one step, or two that
 * ask at once could each end the other's. False when somebody else changed the
 * run first.
 */
export async function putToOwner(
  run: Pick<Run, "userId" | "id" | "agentId" | "task" | "model">,
  from: readonly RunState[],
  kind: Asks,
  words: string,
  notice: { readonly title: string; readonly text: string },
  also?: (transaction: Transaction) => Promise<void>,
  asRead?: RunRead,
): Promise<boolean> {
  const { userId, id, agentId } = run;
  const asks = {
    state: "asks",
    question: words,
    answer: null,
    answerAgent: null,
    lastWords: kind,
    workerTurn: { kind: "question" },
  } as const;
  let tell: (() => void) | undefined;
  const isChanged = await changeRunWith(
    run,
    from,
    asks,
    async (transaction) => {
      await endQuestions(run, transaction);
      await also?.(transaction);
      tell = await askIn(transaction, userId, {
        kind,
        about: id,
        notice: {
          ...notice,
          reason: "question",
          context: run.task,
          model: run.model ?? undefined,
          from: kind === RUN_ASKS ? "Worker" : "Reviewers",
        },
        ...(kind === RUN_ASKS && agentId && { askedBy: { agentId } }),
      });
    },
    asRead,
  );
  tell?.();
  return isChanged;
}

/** Ends what waits in Approvals of a run's own words, and of its readers'. */
export async function endQuestions(
  { userId, id }: Pick<Run, "userId" | "id">,
  transaction: Transaction,
): Promise<void> {
  await withdraw(userId, RUN_ASKS, id, transaction);
  await withdraw(userId, READ_TWICE, id, transaction);
}

/** A task is tried this often by itself. Then it's the owner's. */
export const MOST_TRIES = 2;

/** The page that a notification about the queue opens. */
export const TASKS = "/tasks";
export const HOUR_MS = 3_600_000;
export const QUIET_WORKER = "Its worker has been quiet for an hour.";

/** A Tasks notice about a worker, without an Approvals entry. */
export function tellWorker({ userId, task }: Run, text: string) {
  notify(userId, async () => ({
    reason: "question",
    title: `Task: ${task}`,
    text,
    context: task,
    from: "Tasks",
    path: TASKS,
  }));
}

/** With these, whatever a run was sent to said a clear no, and says the same next time. Anything else may pass. */
export const CLEAR_NO = [
  "invalid_input",
  "not_found",
  "ambiguous",
  "not_allowed",
];

/** Longer than any look lasts. */
export const LOOK_MS = 300_000;

/** With these, a run isn't over. Only `waits` and `works` take a worker's place. */
export const OPEN: readonly RunState[] = [
  ...(["waits", "works", "asks", "handoff", "reported", "checkpoint"] as const),
  ...(["read", "merging", "landing", "merged", "reverting"] as const),
];

export const RUN_STATES = [...OPEN, "done", "failed", "stopped"] as const;

/**
 * With these, a merge is noted or made, and the run is the queue's to finish:
 * the main branch's checks say what becomes of it. Stop and taking its plan
 * out leave it alone, or it would be on the main branch with nobody watching.
 */
export const SETTLING: readonly RunState[] = ["landing", "merged", "reverting"];

/** The plans that a merge keeps paused, until the owner says to go on. */
export const pausedPlans = async (userId: string) =>
  new Set((await stopping(userId)).map(({ plan }) => plan));

/** The owner's Pause, or the plan's own. Asked right before each start and each merge, and never earlier. */
export const isHeld = async (userId: string, plan: string) =>
  (await readPause(userId)) !== undefined ||
  (await pausedPlans(userId)).has(plan);

/**
 * Ends a run, and only from the state that it was read in: a report that came
 * in since then counts, and this doesn't. Only the owner's stop ends any run
 * that isn't over. The run keeps its place until Linear heard of its end.
 * A look that breaks off tries again, and an issue that's already there stays there.
 * `stopped` is no failed try. A reader's end changes nothing in Linear, and
 * no yes: the task is its author's. A run never ends before its task's yes:
 * a look that began before the yes ends it too, and that try has to count.
 */
export async function end(
  run: Pick<Run, "userId" | "id" | "issueId" | "state">,
  state: "done" | "failed" | "stopped",
  now: Date,
  more: RunChange = {},
  from: readonly RunState[] = [run.state],
): Promise<void> {
  const { userId, id, issueId } = run;
  const still = await findRun(userId, id);
  if (!still) return;
  const move = state === "done" ? complete : putBack;
  await endRun(still, from, { state, now, more }, async () => {
    if (state === "done" && isResearch(still.version) && still.report)
      await researchFindings(userId, issueId, id, still.report);
    await move(userId, issueId);
  });
}

/** Linear only gets a task back once no outstanding launch can own it. */
export function refuseStart(
  run: Pick<Run, "userId" | "id">,
  now: Date,
  report: string,
) {
  return failUnsentStart(run, now, report, (issueId) =>
    putBack(run.userId, issueId),
  );
}

/** Retires an obsolete reader without sending a replacement launch. */
export async function retireWaitingReader(
  run: Pick<Run, "userId" | "id">,
  now: Date,
): Promise<boolean> {
  if (await stopUnsentReader(run, now)) return true;
  const { userId, id } = run;
  const saved = await findRun(userId, id);
  if (saved?.state !== "waits" || saved.endedAt !== null || !saved.reads)
    return false;
  const workers = workersOf(userId);
  const found = await workers.find({
    requestId: id,
    model: saved.model,
    text: saved.text,
    ...(saved.startEnvironment && { environment: saved.startEnvironment }),
  });
  if (found) {
    const { state } = await workers.look(found);
    if (state === "works" || state === "asks") await workers.stop(found);
  } else if (
    now.getTime() - (saved.startAdmittedAt ?? saved.createdAt).getTime() <=
    LOOK_MS
  ) {
    // A launch can still be arriving. Give its thread time to appear.
    return false;
  }
  return stopReservedReader(saved, now, found);
}
/** A terminal builder report reserves the run before anything changes in Linear. */
export const REPORTED_FAILED = "reported failed";

export const unreviewedReportOf = (run: Run) =>
  run.state === "reported"
    ? run.lastWords === REPORTED_FAILED
      ? "failed"
      : "done"
    : undefined;

/**
 * A worker waits for the owner: it asked, or it ended without a report. Its
 * place is free, and the task is no failed try. The words are the worker's.
 * An answer to an earlier question goes: it was never one to this.
 */
export async function needsOwner(
  run: Run,
  words: string,
  observed = false,
): Promise<void> {
  const notice = {
    title: `Question: ${run.task}`,
    text: "Its worker waits for you.",
  };
  const from = observed ? [run.state] : (["works", "asks"] as const);
  await putToOwner(
    run,
    from,
    RUN_ASKS,
    words,
    notice,
    undefined,
    observed ? run : undefined,
  );
}
