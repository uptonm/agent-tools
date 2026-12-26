import { NotSure } from "@agent-tools/internal";
import { delegatedAnswers } from "../db/approval-answers";
import { readPause } from "../db/pause";
import {
  approvals,
  approve,
  changeRun,
  endedRuns,
  findRun,
  type Picked,
  type Run,
  readSettings,
  requestOf,
  type Settings,
  type Stops,
  startPlan as savePlan,
  takeBack,
  wrongsOf,
} from "../db/queue";
import {
  type Asked,
  type DecisionKind,
  NoLongerWaiting,
  NotAgain,
  NotNow,
  type Shown,
  type Told,
} from "../decisions/kind";
import { quoted } from "../notify/quoted";
import { knownRepo } from "../repo-texts/for-agents";
import { workersOf } from "../workers";
import { effortOf } from "./effort";
import { reposOff } from "./github";
import { listIssues, listProjects, type PlanIssue } from "./linear";
import { lookSoon } from "./look";
import {
  end,
  MOST_TRIES,
  OPEN,
  ownersMerge,
  READ_TWICE,
  RUN_ASKS,
} from "./runs";
import {
  answerer,
  couldStart,
  foundByEach,
  NEVER,
  NEVER_MAIN,
  readersWords,
  stamp,
  taskContext,
  taskOf,
  versionOf,
  withOriginalContext,
} from "./text";

// What the queue puts in front of the owner or an agent they let answer for them.

const changedSince = (what: string) =>
  new NotAgain(
    `${what} has changed since you looked. Look at it once more.`,
    "ours",
  );

/** As many characters of a worker's words, or of a name, as a list has room for. */
const MOST_TOLD = 300;

/** A model of the owner's order, as the page names it. */
export interface PlanModel {
  /** Its name where it runs, or its ID while nobody can ask there. */
  readonly name: string;
  /** Whose it is, such as "Claude". */
  readonly provider?: string;
  /** How hard it thinks, when it offers a choice. */
  readonly effort?: string;
}

/** What the owner sees of a plan before they start it. */
export interface PlanToStart {
  /** The project's name: as the owner picked it, or as their Linear has it now when it isn't in the queue yet. */
  readonly plan: string;
  /** Where its workers write and the queue merges, such as `github.com/acme/web`. */
  readonly repo: string;
  /**
   * Whether the yes also puts the project into the queue, with this repo. An
   * agent named both. The name is Linear's and the repo is one that the owner
   * switched on, so neither is the agent's word, but that they belong together
   * is.
   */
  readonly adds: boolean;
  /** Its repo was switched off while this waited. The yes counts, and nothing starts before it's on again. */
  readonly isRepoOff?: boolean;
  /** How many workers run at once. */
  readonly workers: number;
  /** In the owner's order: the first one with usage left writes, and the next one reads. */
  readonly models: readonly PlanModel[];
  /** Each task with its exact text: the yes counts for these words, and for no others. */
  readonly tasks: readonly {
    readonly task: string;
    readonly title: string;
    readonly text: string;
    /** The tasks that have to be done first. */
    readonly after: readonly string[];
  }[];
}

/** The tasks of a plan that could start, and don't have the owner's yes for the text that they have now. */
export async function waitingIn(
  userId: string,
  { id }: Pick<Picked, "id">,
): Promise<PlanIssue[]> {
  const yeses = await approvals(userId);
  return (await listIssues(userId, [id])).filter(
    (issue) =>
      couldStart(issue) && yeses.get(issue.id)?.version !== versionOf(issue),
  );
}

/**
 * A project that isn't in the queue, with the repo that an agent named for
 * it, as Linear and our App have them now. Undefined when one of them isn't
 * there any more.
 */
async function offered(
  userId: string,
  id: string,
  repo: string,
): Promise<Picked | undefined> {
  const [projects, name] = await Promise.all([
    listProjects(userId),
    knownRepo(userId, repo.slice(repo.indexOf("/") + 1)),
  ]);
  const project = projects.find((one) => one.id === id);
  if (!project || name === undefined) return undefined;
  return { id, name: project.name, repo: `github.com/${name}` };
}

/** The plan as it stands, or undefined once there's nothing left to say yes to. */
async function planOf({ userId, about }: Pick<Asked, "userId" | "about">) {
  const [id = "", named] = about.split(" ");
  const settings = await readSettings(userId);
  const inQueue = settings.projects.find((one) => one.id === id);
  // In the queue with another repo by now: no agent moves a plan.
  const isElsewhere =
    inQueue && named && inQueue.repo.toLowerCase() !== named.toLowerCase();
  if (isElsewhere) return undefined;
  const picked =
    inQueue ?? (named ? await offered(userId, id, named) : undefined);
  if (!picked) return undefined;
  const waiting = await waitingIn(userId, picked);
  if (waiting.length === 0) return undefined;
  const adds = !inQueue;
  const { workers, models } = settings;
  const efforts = models.map((model) => effortOf(settings, model));
  // All that the page shows and that a yes depends on. What a model is called isn't part of it.
  const version = stamp(
    ...[about, picked.name, picked.repo, adds],
    ...[workers, models, efforts, waiting.map(versionOf)],
  );
  return { picked, adds, settings, waiting, version };
}

/** The owner's models in their order, as the page names them. While nobody can ask where they run, each is only its ID. */
async function modelsOf(
  userId: string,
  settings: Settings,
): Promise<PlanModel[]> {
  const offers = await workersOf(userId)
    .models()
    .catch(() => undefined);
  return settings.models.map((id) => {
    const model = offers?.find((one) => one.id === id);
    if (!model) return { name: id };
    const { name, provider, efforts } = model;
    const effort = effortOf(settings, id);
    return { name, provider, ...(efforts.includes(effort) && { effort }) };
  });
}

/**
 * "Start this plan?" One yes is for every task of it, each with the text that
 * was shown. For a project that isn't in the queue yet, the same yes puts it
 * there with the repo that was shown. A text, a name or a repo that changes
 * while it waits makes it another question.
 */
export const startPlan: DecisionKind<PlanToStart> = {
  async show(asked) {
    const now = await planOf(asked);
    if (!now) return undefined;
    const { picked, adds, settings, waiting, version } = now;
    const tasks = waiting.map((issue) => ({
      ...{ task: issue.identifier, title: issue.title },
      ...{ text: issue.description, after: issue.waitsFor },
    }));
    const isOff = (await reposOff(asked.userId))(picked.repo);
    const details = {
      ...{ plan: picked.name, repo: picked.repo, adds },
      ...(isOff && { isRepoOff: true }),
      ...{ workers: settings.workers, tasks },
      models: await modelsOf(asked.userId, settings),
    };
    // The project's name is Linear's, so it's in the details and not here.
    return { title: "Start this plan?", line: "Plan", version, details };
  },

  told({ title, details }) {
    if (!details) return { summary: title };
    const { plan, repo, adds, tasks } = details;
    const many = tasks.length === 1 ? "1 task" : `${tasks.length} tasks`;
    const isNew = adds ? " The project isn't in the queue yet." : "";
    return {
      summary: `Start the plan ${quoted(plan, MOST_TOLD)} in ${repo}, with ${many}.${isNew}`,
      // Only for a request from before it was kept who asked.
      by: "An agent or the owner. Nobody noted which.",
    };
  },

  async yes(asked) {
    const now = await planOf(asked);
    // Nothing waits any more: this yes was saved before.
    if (!now) return undefined;
    if (now.version !== asked.version) throw changedSince("This plan");
    const { picked, adds, waiting } = now;
    const [delegated] = await delegatedAnswers(asked.userId, asked.id);
    const texts = waiting.map((issue) => ({
      ...{ issueId: issue.id, version: versionOf(issue) },
      plan: picked.id,
      approvedBy: delegated?.agentName,
    }));
    // In one step, and only while the queue is as they saw it.
    const isSaved = await savePlan(
      asked.userId,
      { ...picked, adds },
      texts,
      new Date(),
    );
    if (!isSaved) throw changedSince("This plan");
    lookSoon(asked.userId);
    return undefined;
  },

  // The tasks go on waiting, and anybody can ask again. Nothing was saved for a project that isn't in the queue.
  no: async () => undefined,
};

/** What the owner sees of a run that needs them: which task, and what each worker said. */
export interface RunWords {
  readonly task: string;
  readonly taskText?: string;
  /** In the order of the tries. The words are the worker's, and nobody approved them. */
  readonly tries: readonly { readonly model: string; readonly words: string }[];
}

/** The last thing that was said, and by which model. */
function toldByWorker(
  { title, details }: Shown<RunWords>,
  who: "worker" | "reader",
): Told {
  const last = details?.tries.at(-1);
  if (!last) return { summary: title };
  return {
    summary: `${title}: ${quoted(last.words, MOST_TOLD)}`,
    by: `A ${who} of the queue, on ${last.model}`,
  };
}

/** A run whose own words wait for the owner. One that waits for a request has that in Approvals, and no question. */
async function asking(userId: string, about: string) {
  const run = await findRun(userId, about);
  return run?.state === "asks" && requestOf(run) === undefined
    ? run
    : undefined;
}

async function askedByWorker({ userId, about }: Asked, agentId: string) {
  return (await findRun(userId, about))?.agentId === agentId;
}

const contextOf = (run: Run) =>
  taskContext(run, (id) => findRun(run.userId, id));

type Asks = typeof RUN_ASKS | typeof READ_TWICE;

/**
 * Whether the words that wait are of this kind: the run's own, or those of two
 * readers. Only one of the two does, and an answer to the other one would be
 * handed on under words that it was never for. Of a run that waited before this
 * was noted, nobody knows it, and its entry in Approvals is taken at its word.
 */
const isOfKind = ({ lastWords }: Run, kind: Asks) =>
  lastWords === null || lastWords === kind;

/**
 * Another one each time that something is asked, also when it's the same words
 * again. A run that waited before it was noted whose words wait keeps the one
 * that it had, or an answer from then would be to another question.
 */
const versionOfQuestion = (run: Run) =>
  stamp(
    run.id,
    run.lastWords === null ? (run.question ?? "") : run.sealedQuestion,
  );

/** What the last two readers found, the one that's furthest back first. */
const lastWrongs = async (run: Run) => (await wrongsOf(run)).slice(-MOST_TRIES);

/**
 * Writes the owner's answer to the worker that waits for it. After two
 * readers, it didn't ask anything itself: then what they found goes along, or
 * it wouldn't know what the answer is about. The answer is saved only while
 * the run still waits for exactly this.
 */
async function sendAnswer(
  { userId, id, about, version }: Asked,
  wrote: string | undefined,
  kind: Asks,
) {
  const run = await findRun(userId, about);
  if (run?.answerDecisionId === id) return undefined;
  if (run?.state !== "asks" || !run.workerRun) throw new NoLongerWaiting();
  if (requestOf(run) !== undefined) throw new NoLongerWaiting();
  if (version !== versionOfQuestion(run) || !isOfKind(run, kind)) {
    throw new NoLongerWaiting(changedSince("What it asks").message);
  }
  if (await readPause(userId)) {
    throw new NotNow(
      "Your agents are paused. The worker gets your answer once they go on.",
    );
  }
  const now = new Date();
  const [delegated] = await delegatedAnswers(userId, id);
  // A CLI sign-in can claim an unanswered run after the approval was saved.
  if (delegated && delegated.agentId === run.agentId) {
    throw new NotAgain("You can't answer a request you made yourself.", "ours");
  }
  const answerAgent = delegated?.agentName;
  const answer = (delegated ? wrote : wrote?.trim()) ?? "";
  const context = await contextOf(run);
  const by = answerer(answerAgent);
  const said = answer
    ? `${by} answered:\n\n${answer}`
    : `${by} read this and wrote no answer. Go on as you think best, or report that it can't be done.`;
  const isReaders = kind === READ_TWICE;
  const text = withOriginalContext(
    [
      ...(isReaders
        ? [
            "A second reader found something wrong with your pull request again. What both readers found is at the end.",
          ]
        : []),
      said,
      run.reads ? NEVER : NEVER_MAIN,
      `Task context:\n${context}`,
    ],
    isReaders ? readersWords("") : "Original question from this run:\n",
    isReaders ? foundByEach(await lastWrongs(run)) : (run.question ?? ""),
  );
  const going = {
    state: "works",
    heardAt: now,
    toldAt: null,
    lastWords: null,
  } as const;
  if (!(await changeRun(run, ["asks"], going, run))) {
    const current = await findRun(userId, about);
    if (current?.answerDecisionId === id) return undefined;
    if (
      current?.state === "asks" &&
      isOfKind(current, kind) &&
      versionOfQuestion(current) === version
    ) {
      throw changedSince("What it asks");
    }
    throw new NoLongerWaiting();
  }
  try {
    await workersOf(userId).write(run.workerRun, text);
  } catch (error) {
    // Nobody knows whether it arrived, and twice would arrive twice. The next look sees how the worker is doing.
    if (!(error instanceof NotSure)) {
      // Restore the same question only if the worker hasn't already gone on.
      const { lastWords, heardAt, toldAt } = run;
      const before = {
        state: "asks",
        lastWords,
        heardAt,
        toldAt,
      } as const;
      if (!(await changeRun(run, ["works"], before, { ...run, ...going }))) {
        throw new NoLongerWaiting();
      }
      throw error;
    }
  }
  // A report can arrive while sending. Only a reply that made it this far
  // belongs in the next brief. Keep its decision ID even if the next question
  // is already waiting, without attaching the old reply to the new question.
  const states = [...OPEN, "done", "failed", "stopped"] as const;
  const sameWorker = {
    workerRun: run.workerRun,
    answerDecisionId: run.answerDecisionId,
  };
  const receipt = { answerDecisionId: id };
  const saved = await changeRun(
    run,
    states,
    { ...receipt, answer, answerAgent: answerAgent ?? null },
    { ...sameWorker, sealedQuestion: run.sealedQuestion },
  );
  if (!saved) await changeRun(run, states, receipt, sameWorker);
  // It has a worker again, so the net looks at it.
  lookSoon(userId);
  return undefined;
}

/**
 * A worker that waits for the owner: it asked, or it ended without a report.
 * The answer is the owner's own sentence, and it only goes to the run that's
 * named here, by the ID in our own row.
 */
export const runAsks: DecisionKind<RunWords> = {
  askedByAgent: askedByWorker,
  noWords: "answer",
  async show({ userId, about }) {
    const run = await asking(userId, about);
    if (!run || !isOfKind(run, RUN_ASKS)) return undefined;
    return {
      title: `${run.task} waits for your answer`,
      line: "Task",
      version: versionOfQuestion(run),
      details: {
        task: run.task,
        taskText: await contextOf(run),
        tries: [{ model: run.model, words: run.question ?? "" }],
      },
    };
  },

  told: (shown) => toldByWorker(shown, "worker"),

  no: (asked, wrote) => sendAnswer(asked, wrote, RUN_ASKS),
};

/** The tries that failed since the owner's last yes, the first one first. Undefined when they're fewer than two. */
async function failedOf({ userId, about }: Pick<Asked, "userId" | "about">) {
  const yes = (await approvals(userId)).get(about);
  if (!yes) return undefined;
  const tries = (await endedRuns(userId, about))
    .filter(
      ({ state, endedAt }) =>
        state === "failed" && endedAt !== null && endedAt >= yes.approvedAt,
    )
    .toReversed();
  if (tries.length < MOST_TRIES) return undefined;
  const version = stamp(
    about,
    tries.map(({ id }) => id),
  );
  return { yes, tries, version };
}

/**
 * A task that was tried twice and isn't done. Yes gives it two new tries. No
 * takes the owner's yes away, so it only starts again with a new one.
 */
export const failedTwice: DecisionKind<RunWords> = {
  async askedByAgent(asked, agentId) {
    return (
      (await failedOf(asked))?.tries.some((run) => run.agentId === agentId) ??
      false
    );
  },

  async show(asked) {
    const now = await failedOf(asked);
    const task = now?.tries[0]?.task;
    if (!now || task === undefined) return undefined;
    return {
      title: `${task} failed twice`,
      line: "Task",
      version: now.version,
      details: {
        task,
        tries: now.tries.map(({ model, report }) => ({
          ...{ model, words: report ?? "" },
        })),
      },
    };
  },

  told: (shown) => toldByWorker(shown, "worker"),

  async yes(asked) {
    const now = await failedOf(asked);
    // Nothing left to decide: it was answered before.
    if (!now) return undefined;
    if (now.version !== asked.version) throw changedSince("The task");
    const { version, plan, addedByRunId } = now.yes;
    const [delegated] = await delegatedAnswers(asked.userId, asked.id);
    const text = {
      issueId: asked.about,
      version,
      plan,
      approvedBy: delegated?.agentName,
    };
    // After every try so far, also in the same millisecond: none of them counts for the new ones.
    const last = now.tries.at(-1)?.endedAt?.getTime() ?? 0;
    const at = new Date(Math.max(Date.now(), last + 1));
    await approve(asked.userId, [text], at, addedByRunId);
    lookSoon(asked.userId);
    return undefined;
  },

  async no(asked) {
    if (await failedOf(asked)) await takeBack(asked.userId, asked.about);
    return undefined;
  },
};

/**
 * Two readers found something wrong with a run's pull request, and these are
 * their words. The owner's sentence goes to the author like an answer to its
 * own question. After that, two more readers may find something.
 */
export const readTwice: DecisionKind<RunWords> = {
  askedByAgent: askedByWorker,
  noWords: "answer",
  async show({ userId, about }) {
    const run = await asking(userId, about);
    if (!run || !isOfKind(run, READ_TWICE)) return undefined;
    const wrongs = await lastWrongs(run);
    const tries = wrongs.map(({ model, report: words = "" }) => ({
      ...{ model, words },
    }));
    return {
      title: `${run.task} was read twice and isn't right`,
      line: "Task",
      version: versionOfQuestion(run),
      details: { task: run.task, taskText: await contextOf(run), tries },
    };
  },

  told: (shown) => toldByWorker(shown, "reader"),

  no: (asked, wrote) => sendAnswer(asked, wrote, READ_TWICE),
};

/** What the owner sees of a merge that keeps its plan paused: which one, and what became of it. */
export type PausedPlan = { readonly why: Stops } & Readonly<
  Record<"task" | "pullRequest", string>
>;

/**
 * The main branch's checks failed after the queue's merge. Nothing of that
 * plan starts or is merged until the owner says to go on, whether the merge
 * was taken back or not.
 */
export const planPaused: DecisionKind<PausedPlan> = {
  askedByAgent: askedByWorker,
  async show({ userId, about }) {
    const {
      task,
      pullRequest,
      stops: why,
      wentOnAt,
    } = (await findRun(userId, about)) ?? {};
    if (!task || !pullRequest || !why || wentOnAt) return undefined;
    return {
      title: `${task}: the checks failed after its merge`,
      line: "Plan",
      version: stamp(about, why),
      details: { task, pullRequest, why },
    };
  },

  told: ({ title, details }) => ({
    summary: details ? `${title}: ${details.pullRequest}` : title,
  }),

  async yes({ userId, about }) {
    const run = await findRun(userId, about);
    // Only once its run is over: until then, the next look still needs the note, and asks again.
    if (run?.stops && run.endedAt) {
      await changeRun(run, [run.state], { wentOnAt: new Date() });
    }
    lookSoon(userId);
    return undefined;
  },
};

/** What the owner sees of a pull request that only they merge. */
export type ToMerge = Readonly<Record<"task" | "pullRequest", string>> & {
  /** With a task that a worker added: its text, which the owner reads here for the first time. A worker's words. */
  readonly added?: string;
};

/**
 * A pull request that changes what decides over the repo's checks and its
 * deploy, or one for a task that a worker added. A reader found it fine and
 * its checks passed, and the queue never merges it. The owner's yes is their
 * own merge on GitHub, which the next look finds. No ends the run: the task
 * only starts again with a new yes.
 */
export const mergeYourself: DecisionKind<ToMerge> = {
  askedByAgent: askedByWorker,
  async show({ userId, about }) {
    const run = await findRun(userId, about);
    const { task, pullRequest, commit = null } = run ?? {};
    const waits =
      run?.state === "merging" && run.lastWords === ownersMerge(run);
    if (!waits || !task || !pullRequest) return undefined;
    return {
      title: `${task}: only you can merge it`,
      line: "Task",
      version: stamp(about, commit),
      details: {
        ...{ task, pullRequest },
        ...(run.addedBy && { added: taskOf(run) }),
      },
    };
  },

  told: ({ title, details }) => ({
    summary: details ? `${title}: ${details.pullRequest}` : title,
  }),

  async no({ userId, about, version }) {
    const run = await findRun(userId, about);
    // Merged or moved on meanwhile.
    if (run?.state !== "merging") return undefined;
    if (run.lastWords !== ownersMerge(run)) return undefined;
    if (version !== stamp(about, run.commit))
      throw changedSince("The pull request");
    await takeBack(userId, run.issueId);
    await end(run, "stopped", new Date());
    lookSoon(userId);
    return undefined;
  },
};
