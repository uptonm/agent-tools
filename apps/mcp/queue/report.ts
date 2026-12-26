import { readPull } from "@agent-tools/github";
import { type ToolContext, ToolError } from "@agent-tools/internal";
import { askedOf } from "../approvals/asked";
import {
  approvals,
  approve,
  changeRun,
  changeRunWith,
  claimRun,
  endedRuns,
  findRun,
  type Picked,
  type Run,
  readSettings,
  waitingFor,
} from "../db/queue";
import { ask } from "../decisions/ask";
import type { NewDecision } from "../decisions/kind";
import { quoted } from "../notify/quoted";
import { repoNamed } from "../repo-texts/for-agents";
import {
  hubOf,
  isIn,
  isSamePull,
  pushedHead,
  refuseOff,
  repoPath,
  reposOff,
} from "./github";
import { waitingIn } from "./kinds";
import { addIssue, listIssues, listProjects } from "./linear";
import { lookSoon } from "./look";
import { aboutPlan, end, endQuestions, needsOwner, START_PLAN } from "./runs";
import { answered, NEVER, NEVER_MAIN, versionOf } from "./text";

const NO_WORKER = "The queue has no worker on that run.";

/** Only the owner's CLI or the run's agent on a machine may name it. */
async function runOf(
  { userId, calledBy }: ToolContext,
  id: string,
): Promise<Run> {
  if (!calledBy || ("agentId" in calledBy && !calledBy.onMachine)) {
    throw new ToolError(
      "not_allowed",
      "Only a worker that the queue started can say something about a run, and only with the CLI on the machine where it runs: agent-tools tasks report.",
    );
  }
  const run =
    "agentId" in calledBy
      ? ((await claimRun(userId, id, calledBy.agentId)) ??
        (await findRun(userId, id, calledBy.agentId)))
      : await findRun(userId, id);
  if (run?.state === "waits") {
    throw new ToolError(
      "upstream",
      "The queue doesn't know yet that you started. Say it again in a few minutes.",
    );
  }
  // One that asked may have gone on by itself, or with an answer where it runs.
  if (run?.state !== "works" && run?.state !== "asks") {
    throw new ToolError("not_found", NO_WORKER);
  }
  return run;
}

/** A worker is heard while its run works, or waits for the owner's answer. */
const HEARD = ["works", "asks"] as const;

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
  if (run.checkpointedAt !== null) {
    if (
      run.checkpointBranch === (branch ?? null) &&
      run.checkpointCommit === (commit ?? null) &&
      run.report === words
    ) {
      return "Checkpoint saved. End your turn now. The queue will resume this thread when the machine is available.";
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
  lookSoon(run.userId);
  return "Checkpoint saved. End your turn now. The queue will resume this thread when the machine is available.";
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
async function waits(
  run: Run,
  said: Report,
  calledBy: ToolContext["calledBy"],
): Promise<string> {
  const { userId } = run;
  const { request } = said;
  const isAlone = said.words === undefined && said.pullRequest === undefined;
  if (request === undefined || !isAlone) {
    throw new ToolError(
      "invalid_input",
      "That you wait takes the request's ID, and nothing else.",
    );
  }
  const asked = await askedOf(userId, request);
  if (
    !asked ||
    (calledBy && "agentId" in calledBy && asked.agentId !== calledBy.agentId)
  ) {
    throw new ToolError(
      "not_found",
      "The owner has no request with that ID. It's in the answer of the call that has to be approved.",
    );
  }
  const told = answered(asked, request);
  if (told) return `${told}\n\n${run.reads ? NEVER : NEVER_MAIN}`;
  const waiting = { state: "asks", lastWords: waitingFor(request) } as const;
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
 * What a reader says about the pull request that it was started on: fine, or
 * what's wrong. It only ends the reader's own run, which no other run can
 * do. The next look carries it out, for the commit that the queue noted for
 * this reader, and while its author's run still waits for it.
 */
async function verdict(reader: Run, said: Report & { words: string }) {
  const { is, words } = said;
  if (said.pullRequest !== undefined) {
    throw new ToolError("invalid_input", "A reader names no pull request.");
  }
  if (is === "question") return needsOwner(reader, words).then(() => STOP);
  const found = { report: words, toldAt: null };
  await end(reader, is === "done" ? "done" : "failed", new Date(), found);
  lookSoon(reader.userId);
  return "Noted. You can stop now.";
}

/** What a worker says about its own run. Done with a pull request means done once that's read, and merged by the queue. */
export async function report(
  context: ToolContext,
  said: Report,
): Promise<string> {
  const { run: id, is, words, pullRequest } = said;
  const run = await runOf(context, id);
  if (is === "checkpoint") return checkpoint(run, said);
  if (said.branch !== undefined || said.commit !== undefined) {
    throw new ToolError(
      "invalid_input",
      "Branch and commit are only for a requested checkpoint.",
    );
  }
  if (is === "waiting") return waits(run, said, context.calledBy);
  if (words === undefined || said.request !== undefined) {
    throw new ToolError(
      "invalid_input",
      "Say it in words, and name a request only when you wait for one.",
    );
  }
  if (run.reads) return verdict(run, { ...said, words });
  const { userId, issueId } = run;
  const { projects } = await readSettings(userId);
  const repo = projects.find((picked) => picked.id === run.plan)?.repo;
  if (pullRequest !== undefined && !(repo && isIn(repo, pullRequest))) {
    throw new ToolError(
      "invalid_input",
      `The pull request has to be one in the plan's repo: https://${repo ?? "github.com/owner/name"}/pull/ and its number.`,
    );
  }
  // One that the same run named before counts too: done never completes a task past its pull request.
  const merges = pullRequest ?? run.pullRequest ?? undefined;
  const left = { report: words, ...(merges && { pullRequest: merges }) };
  // One that the queue merged for this task before, and took back: merged as it is, it would count as done.
  const before =
    is === "done" && merges ? await endedRuns(userId, issueId) : [];
  const wasMerged = before.some(
    ({ pullRequest: earlier, stops }) =>
      merges !== undefined &&
      isSamePull(earlier, merges) &&
      (stops === "taken back" || stops === "not known"),
  );
  if (wasMerged) {
    throw new ToolError(
      "invalid_input",
      "The queue merged that pull request before, so it can't be reported again. Open a new one.",
    );
  }
  // The queue only merges into the repo's main branch, so nothing else is taken.
  // While the repo is off, that can't be looked up. The queue looks before it merges in any case, and no report gets lost.
  const isOff = repo !== undefined && (await reposOff(userId))(repo);
  const hub =
    is === "done" && merges && !isOff && (await hubOf(userId, merges));
  const pull = hub && (await readPull(hub.client, hub));
  if (pull && (!pull.isIntoMain || pull.isFromFork)) {
    throw new ToolError(
      "invalid_input",
      "The pull request has to go into the repo's main branch, from a branch of the repo itself.",
    );
  }
  if (is === "question") {
    if (pullRequest) await changeRun(run, HEARD, { pullRequest });
    await needsOwner(run, words);
  } else if (is === "done" && merges) {
    // The queue looks at the pull request next.
    await changeRun(run, HEARD, { ...left, state: "read" });
  } else {
    await end(run, is === "done" ? "done" : "failed", new Date(), left);
  }
  // Its place is free, so the next task starts at once.
  lookSoon(userId);
  if (is === "question") return STOP;
  if (is === "failed") return "Noted. You can stop now.";
  return merges
    ? "Noted. The queue checks for a conflict before a second reader starts. Never merge the pull request yourself. Stop now. If more work is needed, the queue writes to you where you run."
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

/**
 * A worker adds a task to the plan of its own run, and to no other. It starts
 * by itself with the text that Linear says it has. Without that answer
 * there's no yes, and the task waits for the owner's. So does what a worker
 * adds whose own task a worker added: only the owner's own yes passes on.
 */
export async function addTask(
  context: ToolContext,
  task: { run: string; title: string; description: string },
) {
  const run = await runOf(context, task.run);
  if (run.reads)
    throw new ToolError("not_allowed", "A reader may only report.");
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
  const wanted = { title, description, teamId, projectId: plan };
  const issue = await addIssue(userId, wanted).catch(leftToDo);
  const yes = (await approvals(userId)).get(run.issueId);
  const starts = yes?.addedByRunId === null && issue.plan === plan;
  if (starts) {
    const text = { issueId: issue.id, version: versionOf(issue), plan };
    await approve(userId, [text], new Date(), run.id);
    // A place may be free, and a queue that rested has work again.
    lookSoon(userId);
  }
  const next = starts
    ? "It starts by itself when its turn comes."
    : "It waits for the owner's yes.";
  return { task: issue.identifier, url: issue.url, next };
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

/**
 * What the notification says: which plan, where, how many tasks, and what one
 * press does. The name is Linear's, and an agent can have written it, so it's
 * in quotes that it can't end.
 */
function noticeOf(tasks: number, name: string, repo: string) {
  const [them, each] =
    tasks === 1
      ? ["1 task", "starts it, and it's"]
      : [`${tasks} tasks`, "starts them, and each is"];
  const where = `${quoted(name, NAME_CHARACTERS)}, in ${repo.replace("github.com/", "")}`;
  return `${them} of ${where}. One press ${each} merged by itself once a second reader and its checks pass.`;
}

/**
 * Puts a plan in front of the owner, as a request in Approvals. Asking twice
 * for the same plan makes one request, and no agent can answer it.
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
  const waiting = await waitingIn(userId, { id });
  if (waiting.length === 0) {
    throw refuse("No task of that plan waits for the owner's yes.");
  }
  return ask(userId, {
    ...{ kind: START_PLAN, named: name, askedBy },
    about: picked ? id : aboutPlan(id, inRepo),
    notice: {
      title: "Plan to start",
      text: noticeOf(waiting.length, name, inRepo),
    },
  });
}
