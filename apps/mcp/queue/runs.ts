import { readPause } from "../db/pause";
import {
  approvals,
  changeRun,
  changeRunWith,
  findRun,
  type Run,
  type RunChange,
  type RunRead,
  type RunState,
  stopping,
  type Transaction,
  takeBack,
} from "../db/queue";
import { askIn, withdraw, withdrawFrom, withdrawTo } from "../decisions/ask";
import { notify } from "../notify/notify";
import { complete, putBack } from "./linear";
import { stamp, withWords } from "./text";

/** Their entries in `decision-kinds.ts`. */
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
  run: Pick<Run, "userId" | "id">,
  from: readonly RunState[],
  kind: Asks,
  words: string,
  notice: { readonly title: string; readonly text: string },
  options: { workerTurn?: Run["workerTurn"]; asRead?: RunRead } = {},
): Promise<boolean> {
  const { userId, id } = run;
  const asks = {
    state: "asks",
    question: words,
    answer: null,
    lastWords: kind,
    workerTurn: options.workerTurn ?? { kind: "question" },
  } as const;
  let tell: (() => void) | undefined;
  const isChanged = await changeRunWith(
    run,
    from,
    asks,
    async (transaction) => {
      await endQuestions(run, transaction);
      tell = await askIn(transaction, userId, { kind, about: id, notice });
    },
    options.asRead,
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
  notify(userId, async () => ({ title: `Task: ${task}`, text, path: TASKS }));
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
  ...(["waits", "works", "asks"] as const),
  ...(["read", "merging", "landing", "merged", "reverting"] as const),
];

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
 * that isn't over. Linear hears of it first: a look that breaks off after that
 * does it again, and an issue that's already where it goes stays there.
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
  if (!still || !from.includes(still.state)) return;
  const move = state === "done" ? complete : putBack;
  if (!still.reads) await move(userId, issueId);
  const yes = (await approvals(userId)).get(issueId)?.approvedAt;
  const endedAt = yes && yes > now ? yes : now;
  const ended = await changeRun(run, from, { ...more, state, endedAt });
  // A task that's done needs no yes any more.
  if (ended && state === "done" && !still.reads) {
    await takeBack(userId, issueId);
  }
}

/** A worker that still has no words after its one reminder returns its place. */
export async function endEmptyRun(run: Run, now: Date): Promise<void> {
  const author = run.reads ? await findRun(run.userId, run.reads) : run;
  if (author && (!run.reads || author.state === "read"))
    await putBack(run.userId, run.issueId);
  const stopped = { state: "stopped", endedAt: now } as const;
  await changeRunWith(
    run,
    [run.state],
    {
      ...stopped,
      report: "Its worker ended without a message after the reminder.",
    },
    async (transaction) => {
      if (
        !run.reads ||
        (author?.state === "read" &&
          (await changeRun(author, ["read"], stopped, author, transaction)))
      ) {
        await takeBack(run.userId, run.issueId, transaction);
      }
    },
    run,
  );
}

/**
 * A worker waits for the owner: it asked, or it ended without a report. Its
 * place is free, and the task is no failed try. The words are the worker's.
 * An answer to an earlier question goes: it was never one to this.
 */
export async function needsOwner(
  run: Run,
  words: string,
  source: "report" | "turn" = "report",
): Promise<void> {
  const notice = {
    title: `Question: ${run.task}`,
    text: "Its worker waits for you.",
  };
  const from = source === "report" ? (["works", "asks"] as const) : [run.state];
  const kind = source === "turn" ? "unreported" : "question";
  await putToOwner(run, from, RUN_ASKS, words, notice, {
    workerTurn: { kind },
    ...(source !== "report" && { asRead: run }),
  });
}
