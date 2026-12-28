import { randomUUID } from "node:crypto";
import { readPull } from "@agent-tools/github";
import { type ToolContext, ToolError } from "@agent-tools/internal";
import { answerForWorker, askedOf } from "../approvals/asked";
import { agentIdentity } from "../db/agent-profiles";
import {
  changeApprovedRun,
  changeRun,
  changeRunWith,
  claimRun,
  type Difficulty,
  endedRuns,
  findRun,
  isSending,
  type Picked,
  type Run,
  raiseRunLabels,
  readSettings,
  rememberWorkerTask,
  requestOf,
  runIsApproved,
  START_PENDING,
  waitingFor,
} from "../db/queue";
import { ask } from "../decisions/ask";
import type { NewDecision } from "../decisions/kind";
import { quoted } from "../notify/quoted";
import { repoNamed } from "../repo-texts/for-agents";
import { creationByline } from "./creation-byline";
import {
  earlierPullOf,
  hubOf,
  isIn,
  isSamePull,
  pushedHead,
  refuseOff,
  repoOf,
  repoPath,
  reposOff,
} from "./github";
import { type PlanBrief, startPlan, waitingIn } from "./kinds";
import { poolsOf, raiseRouting } from "./labels";
import { addIssue, listIssues, listProjects, recordCheckpoint } from "./linear";
import { lookSoon } from "./look";
import { checkWorkerPull } from "./merge";
import { modelPools } from "./pools";
import { builderNeedsHandoff } from "./routing";
import {
  aboutPlan,
  end,
  endQuestions,
  needsOwner,
  REPORTED_FAILED,
  START_PLAN,
} from "./runs";
import {
  answered,
  isResearch,
  MOST_TEXT,
  NEVER,
  retrySpecWithRun,
  taskContext,
  WORKER_RULES,
  withApprovalContext,
} from "./text";
import { WORKER_SPEC_TOOLS } from "./tool-names";

const NO_WORKER = "The queue has no worker on that run.";

/** Only the owner's CLI or the run's agent on a machine may name it. */
async function runOf(
  { userId, calledBy }: ToolContext,
  id: string,
  savingCheckpoint = false,
): Promise<Run> {
  if (!calledBy || ("agentId" in calledBy && !calledBy.onMachine)) {
    throw new ToolError(
      "not_allowed",
      "Only a worker that the queue started can say something about a run, and only with the CLI on the machine where it runs: agent-tools tasks report.",
    );
  }
  const agentId = "agentId" in calledBy ? calledBy.agentId : undefined;
  const run = await findRun(userId, id);
  if (agentId && run?.agentId && run.agentId !== agentId) {
    throw new ToolError("not_found", NO_WORKER);
  }
  if (run?.state === "waits") {
    throw new ToolError("upstream", START_PENDING);
  }
  // One that asked may have gone on by itself, or with an answer where it runs.
  if (run?.state !== "works" && run?.state !== "asks") {
    throw new ToolError("not_found", NO_WORKER);
  }
  if (run.afterCheckpoint && !savingCheckpoint)
    throw new ToolError(
      "not_allowed",
      "This worker must push and report its checkpoint before stopping.",
    );
  return run;
}

/** A worker is heard while its run works, or waits for the owner's answer. */
const HEARD = ["works", "asks"] as const;

/** Validating a call can take time. Claim only a run that's still available. */
async function claimActiveRun(run: Run, calledBy: ToolContext["calledBy"]) {
  if (!calledBy || !("agentId" in calledBy)) return run;
  const claimed = await claimRun(run.userId, run.id, calledBy.agentId, true);
  if (!claimed) throw new ToolError("not_found", NO_WORKER);
  return claimed;
}

export interface Report {
  readonly run: string;
  readonly is: "done" | "failed" | "question" | "waiting" | "checkpoint";
  /** What it did, why it can't be done, or what it asks. Not with `waiting`. */
  readonly words?: string | undefined;
  readonly pullRequest?: string | undefined;
  /** With `waiting`: the request in Approvals that its worker waits for. */
  readonly request?: string | undefined;
  readonly branch?: string | undefined;
  readonly commit?: string | undefined;
}

async function checkpoint(
  run: Run,
  { words, branch, commit, pullRequest, request }: Report,
) {
  if (
    !run.checkpointAskedAt ||
    run.state !== "works" ||
    run.resumedAt !== null ||
    !words ||
    pullRequest ||
    request ||
    (branch === undefined) !== (commit === undefined) ||
    (!run.reads && !branch)
  ) {
    throw new ToolError(
      "invalid_input",
      "A requested checkpoint needs a progress note and the pushed branch and commit. Readers with no changed files can report only a note.",
    );
  }
  const receipt = run.afterCheckpoint
    ? "Checkpoint saved. End your turn now. The queue will stop this run."
    : "Checkpoint saved. End your turn now. The queue will resume this thread when the machine is available.";
  if (run.checkpointedAt !== null) {
    if (
      run.checkpointBranch === (branch ?? null) &&
      run.checkpointCommit === (commit ?? null) &&
      run.report === words
    ) {
      return receipt;
    }
    throw new ToolError(
      "not_allowed",
      "This drain already has a checkpoint for the worker.",
    );
  }
  if (branch && commit) {
    const { projects } = await readSettings(run.userId);
    const repo = projects.find(({ id }) => id === run.plan)?.repo;
    if (!repo || (await pushedHead(run.userId, repo, branch)) !== commit) {
      throw new ToolError(
        "invalid_input",
        "That commit is not the head of the pushed branch in the plan's repository.",
      );
    }
  }
  const noted = await changeRun(
    run,
    ["works"],
    {
      checkpointBranch: branch ?? null,
      checkpointCommit: commit ?? null,
      checkpointedAt: new Date(),
      report: words,
    },
    {
      checkpointAskedAt: run.checkpointAskedAt,
      checkpointedAt: null,
      resumedAt: null,
    },
  );
  if (!noted) throw new ToolError("not_found", NO_WORKER);
  // Only the winner writes a note, even if the receipt is sent twice.
  if (commit) {
    try {
      await recordCheckpoint(run.userId, run.issueId, commit);
    } catch {
      lookSoon(run.userId);
      return "Checkpoint saved. The issue note could not be confirmed. Mention this in your final reply and end your turn now.";
    }
  }
  lookSoon(run.userId);
  return receipt;
}
const STOP =
  "The owner was asked. Stop now: their answer is written to you where you run.";

/**
 * A worker waits for the owner's answer to a call of its own, and says which
 * request that is. Only the agent that asked can name it. The owner's CLI
 * can name any request of theirs.
 * The run's place is free, and it's no failed try. The next look that finds
 * the request answered writes that to this run, and to no other.
 *
 * One that's answered already is said right here, and nothing is written:
 * otherwise the run would wait for what has happened.
 */
async function waits(context: ToolContext, said: Report): Promise<string> {
  const run = await runOf(context, said.run);
  const { userId, calledBy } = context;
  const agentId =
    calledBy && "agentId" in calledBy ? calledBy.agentId : undefined;
  const request = said.request?.toLowerCase();
  const isAlone = said.words === undefined && said.pullRequest === undefined;
  if (request === undefined || !isAlone) {
    throw new ToolError(
      "invalid_input",
      "That you wait takes the request's ID, and nothing else.",
    );
  }
  const asked = await askedOf(userId, request, run.id);
  if (!asked || (agentId && asked.agentId !== agentId)) {
    throw new ToolError(
      "not_found",
      "The owner has no request with that ID. It's in the answer of the call that has to be approved.",
    );
  }
  if (asked.unscopedSpecIsRunning) {
    throw new ToolError(
      "upstream",
      "The earlier spec read is still running. Try this report again in a few minutes.",
    );
  }
  if (asked.retrySpecWithRun) {
    return `${retrySpecWithRun(run.id)}\n\n${run.reads ? NEVER : WORKER_RULES}`;
  }
  if (asked.status !== "waiting" && asked.status !== "running") {
    // A finished unscoped spec may no longer have the input that named a run.
    const active =
      asked.workerRunId || !WORKER_SPEC_TOOLS.includes(asked.tool)
        ? await claimActiveRun(run, calledBy)
        : run;
    const delegated = await answerForWorker(userId, asked, active.agentId);
    const told = answered(asked, request, delegated);
    const task = delegated
      ? await taskContext(active, (id) => findRun(userId, id))
      : "";
    if (told)
      return withApprovalContext(told, active, delegated, task, request);
  }
  const waiting = {
    state: "asks",
    lastWords: waitingFor(request),
    ...(requestOf(run) !== request && { toldAt: null }),
    workerTurn: null,
    ...(agentId && { agentId }),
  } as const;
  // What it asked the owner before is no question any more: it went on by itself.
  const isNoted = await changeRunWith(run, HEARD, waiting, (transaction) =>
    endQuestions(run, transaction),
  );
  if (!isNoted) throw new ToolError("not_found", NO_WORKER);
  // The answer can have come meanwhile, and its place is free.
  lookSoon(userId);
  return "Noted. Stop now: you're told where you run once the owner has answered.";
}

/**
 * Records a final report from a reader that was already running.
 * Its report changes only that reader's run.
 */
async function verdict(
  reader: Run,
  said: Report & { words: string },
  calledBy: ToolContext["calledBy"],
) {
  const { is, words } = said;
  if (said.pullRequest !== undefined) {
    throw new ToolError("invalid_input", "A reader names no pull request.");
  }
  const run = await claimActiveRun(reader, calledBy);
  if (is === "question") return needsOwner(run, words).then(() => STOP);
  const found = { report: words, toldAt: null };
  await end(run, is === "done" ? "done" : "failed", new Date(), found);
  lookSoon(run.userId);
  return "Noted. You can stop now.";
}

/** What a worker says about its own run. An open pull request is checked so the worker knows who merges it. */
export async function report(
  context: ToolContext,
  said: Report,
): Promise<string> {
  const { run: id, is, words, pullRequest } = said;
  if (is === "checkpoint")
    return checkpoint(await runOf(context, id, true), said);
  if (said.branch !== undefined || said.commit !== undefined) {
    throw new ToolError(
      "invalid_input",
      "Branch and commit are only for a requested checkpoint.",
    );
  }
  if (is === "waiting") return waits(context, said);
  if (words === undefined || said.request !== undefined) {
    throw new ToolError(
      "invalid_input",
      "Say it in words, and name a request only when you wait for one.",
    );
  }
  let run = await runOf(context, id);
  if (run.reads) return verdict(run, { ...said, words }, context.calledBy);
  const research = isResearch(run.version);
  if (research && pullRequest !== undefined)
    throw new ToolError(
      "not_allowed",
      "A research run cannot report a pull request.",
    );
  const { userId, issueId } = run;
  const { projects } = await readSettings(userId);
  const repo = projects.find((picked) => picked.id === run.plan)?.repo;
  const withdrawn = is === "done" && !(await runIsApproved(run));
  // A PR explicitly named by this worker takes precedence over what a stopped
  // or failed builder left. Check whether that earlier PR is still open now.
  const named = pullRequest ?? run.pullRequest ?? undefined;
  const earlier =
    !research && is === "done" && named === undefined
      ? await earlierPullOf(userId, issueId, withdrawn ? undefined : repo)
      : undefined;
  const candidate = named ?? earlier;
  const stopWithPull = async (url: string) => {
    await end(
      run,
      "stopped",
      new Date(),
      { report: words, pullRequest: url },
      HEARD,
    );
    lookSoon(userId);
    return "Noted. The approval was taken back. You can stop now.";
  };
  if (withdrawn && candidate && repoOf(candidate)) {
    run = await claimActiveRun(run, context.calledBy);
    return stopWithPull(candidate);
  }
  if (pullRequest !== undefined && !(repo && isIn(repo, pullRequest))) {
    throw new ToolError(
      "invalid_input",
      `The pull request has to be one in the plan's repo: https://${repo ?? "github.com/owner/name"}/pull/ and its number.`,
    );
  }
  // A pull request that was taken back cannot be reported as done.
  const before =
    is === "done" && candidate ? await endedRuns(userId, issueId) : [];
  const wasMerged = before.some(
    ({ pullRequest: earlier, stops }) =>
      candidate !== undefined &&
      isSamePull(earlier, candidate) &&
      (stops === "taken back" || stops === "not known"),
  );
  if (wasMerged) {
    throw new ToolError(
      "invalid_input",
      "That pull request was already taken back or its revert was unconfirmed. Open a new one.",
    );
  }
  const hub =
    is === "done" &&
    candidate &&
    repo !== undefined &&
    !(await reposOff(userId))(repo) &&
    (await hubOf(userId, candidate));
  const pull = hub && (await readPull(hub.client, hub));
  const url =
    earlier && pull && pull.state === "CLOSED" ? undefined : candidate;
  if (url && pull && (!pull.isIntoMain || pull.isFromFork)) {
    throw new ToolError(
      "invalid_input",
      "The pull request has to go into the repo's main branch, from a branch of the repo itself.",
    );
  }
  run = await claimActiveRun(run, context.calledBy);
  if (is === "question") {
    if (pullRequest) await changeRun(run, HEARD, { pullRequest });
    await needsOwner(run, words);
    lookSoon(userId);
    return STOP;
  }
  const left = {
    report: words,
    workerTurn: null,
    ...(url && { pullRequest: url }),
  };
  if (is === "done" && url) {
    const waitForReply =
      "An approval reply is still being delivered. Report the pull request again once it settles.";
    if (isSending(run, new Date())) return waitForReply;
    if (!hub || !pull || pull.state === "OPEN") {
      if (
        !(await changeApprovedRun(
          run,
          HEARD,
          { ...left, state: "works" },
          {
            lastWords: run.lastWords,
          },
        ))
      ) {
        if (!(await runIsApproved(run))) return stopWithPull(url);
        const current = await findRun(userId, run.id);
        if (current && isSending(current, new Date())) return waitForReply;
        throw new ToolError("not_found", NO_WORKER);
      }
      if (!hub || !pull)
        return "The queue can't read this repo. Wait until the owner enables it before merging, then report the pull request again.";
    }
    if (pull.state === "CLOSED") {
      await end(run, "failed", new Date(), left, HEARD);
      lookSoon(userId);
      return "This pull request was closed. The next try needs a new one.";
    }
    if (pull.state === "OPEN") {
      const answer = await checkWorkerPull(run, url, words, hub, pull);
      if (answer) {
        lookSoon(userId);
        return answer;
      }
    } else if (pull.mergeCommit) {
      const merged = {
        ...left,
        state: "merged",
        commit: pull.mergeCommit,
        heardAt: new Date(),
        toldAt: null,
      } as const;
      if (await changeApprovedRun(run, HEARD, merged)) {
        lookSoon(userId);
        return "Noted. The pull request is merged. The queue is watching the main branch checks. Verify the deploy.";
      }
    } else {
      throw new ToolError(
        "upstream",
        "GitHub hasn't shown the merge commit yet. Report again in a moment.",
      );
    }
    if (!(await runIsApproved(run))) return stopWithPull(url);
    throw new ToolError("not_found", NO_WORKER);
  }
  const reported = {
    ...left,
    state: "reported",
    ...(is === "failed" && { lastWords: REPORTED_FAILED }),
  } as const;
  if (!(await changeRun(run, HEARD, reported))) {
    throw new ToolError("not_found", NO_WORKER);
  }
  await end({ ...run, ...reported }, is, new Date());
  lookSoon(userId);
  return is === "failed"
    ? "Noted. You can stop now."
    : "Noted. The task is done.";
}

/**
 * Linear refused a new task, such as when a free workspace is full, or its
 * answer got lost. Only the worker hears of that, so it writes the task where
 * the owner reads it.
 */
function leftToDo(error: unknown): never {
  if (!(error instanceof ToolError)) throw error;
  throw new ToolError(
    error.code,
    `${error.message} Write it into the description of your pull request, under "Left to do", so the owner reads it there.`,
    { cause: error },
  );
}

/** A worker adds an unapproved task to its own plan. */
export async function addTask(
  context: ToolContext,
  task: { run: string; title: string; description: string },
) {
  const run = await runOf(context, task.run);
  if (run.reads)
    throw new ToolError("not_allowed", "A reader may only report.");
  if (isResearch(run.version))
    throw new ToolError(
      "not_allowed",
      "A research worker cannot add build tasks.",
    );
  const { userId, plan } = run;
  const { projects } = await readSettings(userId);
  if (!projects.some(({ id }) => id === plan)) {
    throw new ToolError(
      "not_found",
      "The owner took this plan out of the queue, so nothing can be added to it.",
    );
  }
  const own = (await listIssues(userId, [plan])).find(
    ({ id }) => id === run.issueId,
  );
  if (!own) {
    throw new ToolError(
      "not_found",
      "Your own task isn't in its plan any more, so nothing can be added there.",
    );
  }
  const { title, description } = task;
  const { teamId } = own;
  const id = randomUUID();
  const caller = context.calledBy;
  const author =
    caller && "agentId" in caller
      ? ((await agentIdentity(userId, caller.agentId))?.name ?? caller.agentId)
      : "Queue worker";
  const text = `${creationByline(author, run)}\n\n${description}`;
  if (text.length > MOST_TEXT) {
    throw new ToolError(
      "invalid_input",
      "Shorten the task text to leave room for its attribution.",
    );
  }
  await claimActiveRun(run, caller);
  await rememberWorkerTask(userId, id, run.id);
  const issue = await addIssue(userId, {
    id,
    title,
    description: text,
    teamId,
    projectId: plan,
  }).catch(leftToDo);
  return {
    task: issue.identifier,
    url: issue.url,
    next: "It waits for the owner's yes.",
  };
}

/** Only an author can raise the classification of its own active task. */
export async function raiseLabels(
  context: ToolContext,
  {
    run: id,
    difficulty,
    sensitive,
  }: {
    run: string;
    difficulty?: Difficulty | undefined;
    sensitive?: boolean | undefined;
  },
) {
  const run = await runOf(context, id);
  if (run.reads)
    throw new ToolError("not_allowed", "A reader may only report.");
  if (isResearch(run.version))
    throw new ToolError(
      "not_allowed",
      "A research worker cannot add build tasks.",
    );
  if (!difficulty && !sensitive)
    throw new ToolError("invalid_input", "Say which difficulty or Sensitive.");
  const pools = modelPools(await readSettings(run.userId));
  const { calledBy } = context;
  const raised = await raiseRunLabels(
    run,
    calledBy && "agentId" in calledBy ? calledBy.agentId : undefined,
    (saved, approved) =>
      raiseRouting(saved, { difficulty, sensitive }, approved),
    (model, current, routing) =>
      builderNeedsHandoff(model, current, routing, pools),
    (transaction) => endQuestions(run, transaction),
  );
  if (!raised)
    throw new ToolError(
      "not_found",
      "The queue has no labels to raise for this run.",
    );
  const { routing, handoff } = raised;
  if (handoff) lookSoon(run.userId);
  return {
    ...routing,
    ...poolsOf(routing),
    ...(handoff && { next: "Stop now. The queue will start a new builder." }),
  };
}
const refuse = (message: string) => new ToolError("invalid_input", message);

/** The one project that's meant, by its ID or its exact name: among those in the queue and those that are open in Linear. */
async function projectNamed(
  userId: string,
  plan: string,
  inQueue: readonly Picked[],
): Promise<Pick<Picked, "id" | "name">> {
  const byId = inQueue.find(({ id }) => id === plan);
  if (byId) return byId;
  // One in the queue comes first, with the name that the owner picked it under.
  const known = [...inQueue, ...(await listProjects(userId))];
  const named = new Map(
    known.filter(({ name }) => name === plan).map((one) => [one.id, one]),
  );
  const open = known.find(({ id }) => id === plan);
  if (open) return open;
  const [found] = named.values();
  if (named.size > 1) {
    throw refuse(
      "Two of the owner's projects have that name. Say which one by its ID, from Linear or from tasks_list_tasks.",
    );
  }
  if (!found) {
    throw new ToolError(
      "not_found",
      "The owner's Linear has no open project with that name or ID.",
    );
  }
  return found;
}

/** Longer than most names. */
const NAME_CHARACTERS = 60;

/** A replacement for a project outside the queue needs fresh GitHub validation, just like the first press. */
export async function validatePlanRepo(
  userId: string,
  { repo, adds }: { repo: string; adds: boolean },
) {
  if (!adds) return refuseOff(userId, repo);
  const name = await repoNamed(userId, repo.replace("github.com/", ""));
  if (repo !== `github.com/${name}`)
    throw refuse("The repo changed. Reopen the plan.");
}

/**
 * What the notification says: which plan, where, how many tasks, and what one
 * press does. The name is Linear's, and an agent can have written it, so it's
 * in quotes that it can't end.
 */
export function noticeOf(tasks: number, name: string, repo: string) {
  const count = tasks === 1 ? "1 task" : `${tasks} tasks`;
  const where = `${quoted(name, NAME_CHARACTERS)}, in ${repo.replace("github.com/", "")}`;
  return `Start ${count} from ${where}. Workers merge their own pull requests after the required checks pass.`;
}

/**
 * Puts a plan in front of the owner, as a request in Approvals. Asking twice
 * for the same plan makes one request. The approval gateway checks who may answer it.
 *
 * With a repo, the project doesn't have to be in the queue: the owner's yes
 * then puts it there. Until then nothing of it is saved in their settings.
 * The project is one of their Linear and the repo one that they switched on,
 * each matched exactly, or the owner isn't asked at all. No agent moves a
 * plan that's in the queue to another repo, and none starts while its repo is
 * off.
 *
 * Who asked first is kept with the request. Undefined when nobody can say.
 */
export async function askToStart(
  userId: string,
  askedBy: NewDecision["askedBy"],
  plan: string,
  repo?: string,
  brief?: PlanBrief,
): Promise<string> {
  const { projects } = await readSettings(userId);
  const { id, name } = await projectNamed(userId, plan, projects);
  const picked = projects.find((one) => one.id === id);
  const path = repo === undefined ? undefined : repoPath(repo);
  if (repo !== undefined && !path) {
    throw refuse("Say the repo as owner/name, such as acme/web.");
  }
  if (!picked && !path) {
    throw refuse(
      "That project isn't in the owner's queue yet. Say its repo too, as owner/name: their yes then puts it there.",
    );
  }
  const isElsewhere =
    picked &&
    path &&
    picked.repo.toLowerCase() !== `github.com/${path}`.toLowerCase();
  if (isElsewhere) {
    throw refuse(
      `That plan is in the queue already, with the repo ${picked.repo}. Only the owner moves a plan to another repo, on the Tasks page.`,
    );
  }
  if (picked) await refuseOff(userId, picked.repo);
  // GitHub is asked before the owner is: a repo that's off, or that our App doesn't see, is refused here.
  const inRepo =
    picked?.repo ?? `github.com/${await repoNamed(userId, path ?? "")}`;
  const waiting = await waitingIn(
    userId,
    { id },
    !!askedBy && "isOwner" in askedBy,
  );
  if (waiting.length === 0) {
    throw refuse("No task of that plan waits for the owner's yes.");
  }
  const about = picked ? id : aboutPlan(id, inRepo);
  const pinned = await startPlan.show({
    userId,
    id,
    about,
    context: { brief },
  });
  if (!pinned?.details || pinned.details.isRepoOff)
    throw refuse("The plan changed. Reopen it.");
  return ask(userId, {
    ...{ kind: START_PLAN, named: name, askedBy },
    context: { pinned },
    about,
    notice: {
      title: "Plan to start",
      text: noticeOf(pinned.details.tasks.length, name, inRepo),
    },
  });
}
