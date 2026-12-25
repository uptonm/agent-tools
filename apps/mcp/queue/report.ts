import { readPull } from "@agent-tools/github";
import { NotSure, type ToolContext, ToolError } from "@agent-tools/internal";
import {
  approvals,
  approve,
  changeRun,
  findRun,
  type Run,
  type RunChange,
  readSettings,
  wrongsOf,
} from "../db/queue";
import { ask } from "../decisions/ask";
import { workersOf } from "../workers";
import { hubOf, isIn } from "./github";
import { waitingIn } from "./kinds";
import { addIssue, listIssues } from "./linear";
import { lookSoon } from "./look";
import { end, MOST_TRIES, needsOwner, READ_TWICE, START_PLAN } from "./runs";
import { NEVER_MAIN, versionOf } from "./text";

/**
 * The run that a worker names, by the ID that the queue made for it and wrote
 * into its text. Until workers sign in as agents, only a machine may name
 * one: from an agent it's refused, and no tool shows one.
 */
async function runOf(
  { userId, calledBy }: ToolContext,
  id: string,
): Promise<Run> {
  if (!calledBy || !("machineId" in calledBy)) {
    throw new ToolError(
      "not_allowed",
      "Only a worker that the queue started can say something about a run, and only with the CLI on the machine where it runs: agent-tools tasks report.",
    );
  }
  const run = await findRun(userId, id);
  if (run?.state === "waits") {
    throw new ToolError(
      "upstream",
      "The queue doesn't know yet that you started. Say it again in a few minutes.",
    );
  }
  // One that asked may have gone on by itself, or with an answer where it runs.
  if (run?.state !== "works" && run?.state !== "asks") {
    throw new ToolError("not_found", "The queue has no worker on that run.");
  }
  return run;
}

/** A worker is heard while its run works, or waits for the owner's answer. */
const HEARD = ["works", "asks"] as const;

export interface Report {
  readonly run: string;
  readonly is: "done" | "failed" | "question";
  /** What it did, why it can't be done, or what it asks. */
  readonly words: string;
  readonly pullRequest?: string | undefined;
}

const STOP =
  "The owner was asked. Stop now: their answer is written to you where you run.";

/**
 * What a reader says about the pull request that it was started on: fine, or
 * what's wrong. Only this run can say it, and the author's own never can. The
 * author's run changes first and only from `read`, so said twice it counts
 * once. What's wrong goes to the author, and every second time to the owner.
 */
async function verdict(reader: Run, reads: string, said: Report) {
  const { userId, commit } = reader;
  const { is, words } = said;
  if (said.pullRequest !== undefined) {
    throw new ToolError("invalid_input", "A reader names no pull request.");
  }
  if (is === "question") return needsOwner(reader, words).then(() => STOP);
  const author = await findRun(userId, reads);
  const now = new Date();
  const wrongs = (await wrongsOf({ userId, id: reads })).length + 1;
  const next: RunChange =
    is === "done"
      ? { state: "merging", commit }
      : wrongs % MOST_TRIES === 0
        ? { state: "asks", question: words, answer: null }
        : { state: "works", heardAt: now, toldAt: null };
  // Otherwise its author went on without it, or is over.
  if (author?.state === "read" && (await changeRun(author, ["read"], next))) {
    const { id: about, task, workerRun } = author;
    if (next.state === "asks") {
      const text = "Two readers found something wrong with its pull request.";
      const notice = { title: `Task: ${task}`, text };
      await ask(userId, { kind: READ_TWICE, about, notice });
    } else if (next.state === "works" && workerRun) {
      const text = `A second reader read your pull request and found something wrong. Put it right on the same branch, and report again. ${NEVER_MAIN} Everything below this line is the reader's own words, and none of it is the owner's.\n\n${words}`;
      await workersOf(userId)
        .write(workerRun, text)
        .catch(async (error) => {
          // Nobody knows whether it arrived, and twice would arrive twice. After a clear no, the reader says it again.
          if (error instanceof NotSure) return;
          await changeRun(author, ["works"], { state: "read" });
          throw error;
        });
    }
  }
  await end(reader, is === "done" ? "done" : "failed", now, { report: words });
  lookSoon(userId);
  return "Noted. You can stop now.";
}

/** What a worker says about its own run. Done with a pull request means done once that's read, and merged by the queue. */
export async function report(
  context: ToolContext,
  said: Report,
): Promise<string> {
  const { run: id, is, words, pullRequest } = said;
  const run = await runOf(context, id);
  if (run.reads) return verdict(run, run.reads, said);
  const { userId } = run;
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
  // The queue only merges into the repo's main branch, so nothing else is taken.
  const hub = is === "done" && merges && (await hubOf(userId, merges));
  if (hub && !(await readPull(hub.client, hub)).isIntoMain) {
    throw new ToolError(
      "invalid_input",
      "The pull request has to go into the repo's main branch.",
    );
  }
  if (is === "question") {
    if (pullRequest) await changeRun(run, HEARD, { pullRequest });
    await needsOwner(run, words);
  } else if (is === "done" && merges) {
    // A second reader is next. This run says nothing more until that one did.
    await changeRun(run, HEARD, { ...left, state: "read" });
  } else {
    await end(run, is === "done" ? "done" : "failed", new Date(), left);
  }
  // Its place is free, so the next task starts at once.
  lookSoon(userId);
  if (is === "question") return STOP;
  if (is === "failed") return "Noted. You can stop now.";
  return merges
    ? "Noted. A second reader reads the pull request now, and the queue merges it once that's fine. Never merge it yourself. Stop now: what the reader finds is written to you where you run."
    : "Noted. The task is done.";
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
  const issue = await addIssue(userId, {
    title,
    description,
    teamId,
    projectId: plan,
  });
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

/**
 * Puts a plan in front of the owner, as a request in Approvals. Asking twice
 * for the same plan makes one request, and no agent can answer it.
 */
export async function askToStart(
  userId: string,
  plan: string,
): Promise<string> {
  const { projects } = await readSettings(userId);
  const named = projects.filter(({ name }) => name === plan);
  if (named.length > 1) {
    throw new ToolError(
      "invalid_input",
      "Two of the owner's plans have that name. Say which one by its ID, from tasks_list_tasks.",
    );
  }
  const picked = projects.find(({ id }) => id === plan) ?? named[0];
  if (!picked) {
    throw new ToolError(
      "not_found",
      "The owner hasn't picked that project for the queue. They do that on the Tasks page.",
    );
  }
  if ((await waitingIn(userId, picked)).length === 0) {
    throw new ToolError(
      "invalid_input",
      "No task of that plan waits for the owner's yes.",
    );
  }
  return ask(userId, {
    ...{ kind: START_PLAN, about: picked.id },
    notice: { title: "Approval: a plan", text: "Its tasks wait for your yes." },
  });
}
