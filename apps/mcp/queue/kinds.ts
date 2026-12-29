import { NotSure } from "@agent-tools/internal";
import { z } from "zod";
import { delegatedAnswers } from "../db/approval-answers";
import { resumeInPlace } from "../db/cordons";
import { fleet } from "../db/fleet";
import { readPause } from "../db/pause";
import {
  type Approved,
  approvals,
  changeRun,
  endedRuns,
  findRun,
  grantTaskRetry,
  openBuilders,
  type Picked,
  type PoolName,
  type Run,
  readSettings,
  requestOf,
  SENDING,
  type Stops,
  startPlan as savePlan,
  stopAndWithdraw,
  takeBack,
  workerTasks,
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
import { reposOff } from "./github";
import {
  labelChips,
  poolsOf,
  reviewedLabels,
  type TaskLabelChips,
} from "./labels";
import {
  listIssues,
  ownerPlanIssues,
  ownerProjects,
  type PlanIssue,
  putBack,
} from "./linear";
import { lookSoon } from "./look";
import { modelPools } from "./pools";
import { sentBackWrongs } from "./routing";
import {
  MOST_TRIES,
  ownersMerge,
  READ_TWICE,
  RUN_ASKS,
  RUN_STATES,
} from "./runs";
import {
  answerer,
  foundByEach,
  NEVER,
  needsApproval,
  primaryOnly,
  readersWords,
  stamp,
  taskContext,
  taskOf,
  versionOf,
  WORKER_RULES,
  withOriginalContext,
} from "./text";
import { deliverAnswer, sendingAnswer } from "./worker-turn";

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
  readonly id?: string;
  /** Its name where it runs, or its ID while nobody can ask there. */
  readonly name: string;
  /** Whose it is, such as "Claude". */
  readonly provider?: string;
  /** How hard it thinks, when it offers a choice. */
  readonly effort?: string;
}

/** What the owner sees of a plan before they start it. */
export interface PlanBrief {
  readonly reason?: string | undefined;
  readonly risk?: string | undefined;
  readonly recommendation?: string | undefined;
  readonly evidence?: string | undefined;
}

export interface PlanToStart {
  readonly supersedes?: string;
  readonly needsReplacement?: boolean;
  readonly brief?: PlanBrief | undefined;
  /** The project's name: as the owner picked it, or as their Linear has it now when it isn't in the queue yet. */
  readonly plan: string;
  /** Where its workers open and merge pull requests, such as `github.com/acme/web`. */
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
  readonly usesFleet?: boolean;
  readonly pools: readonly {
    readonly name: PoolName;
    readonly models: readonly PlanModel[];
  }[];
  /** Each task with its exact text and the labels the owner will approve. */
  readonly tasks: readonly {
    readonly task: string;
    readonly title: string;
    readonly text: string;
    /** The tasks that have to be done first. */
    readonly after: readonly string[];
    readonly primaryOnly?: boolean;
    readonly labels: TaskLabelChips;
  }[];
}

/** The tasks of a plan that could start, and don't have the owner's yes for the text that they have now. */
export async function waitingIn(
  userId: string,
  { id }: Pick<Picked, "id">,
  complete = false,
  known?: ReadonlyMap<string, Approved>,
): Promise<PlanIssue[]> {
  const yeses = known ?? (await approvals(userId));
  const [issues, busy] = await Promise.all([
    (complete ? ownerPlanIssues : listIssues)(userId, [id]),
    openBuilders(userId),
  ]);
  return issues.filter((issue) =>
    needsApproval(issue, yeses.get(issue.id), busy),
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
    ownerProjects(userId),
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
  const yeses = await approvals(userId);
  const issues = await waitingIn(userId, picked, true, yeses);
  if (issues.length === 0) return undefined;
  const waiting = issues.map((issue) => {
    const version = versionOf(issue);
    const earlier = yeses.get(issue.id);
    return {
      issue,
      version,
      labels: reviewedLabels(
        issue,
        earlier?.version === version ? earlier.labels : null,
      ),
    };
  });
  const origins = await workerTasks(
    userId,
    waiting.map(({ issue }) => issue.id),
  );
  const ownerOnly = origins.size > 0;
  const adds = !inQueue;
  const { workers } = settings;
  const destinations = await fleet(userId);
  const configured = modelPools(settings);
  const names = new Set(
    waiting.flatMap(({ labels }) => {
      const { builderPool, reviewerPool } = poolsOf(labels.routing);
      return [builderPool, reviewerPool];
    }),
  );
  const pools = [...names].map((name) => ({ name, members: configured[name] }));
  // All that the page shows and that a yes depends on. What a model is called isn't part of it.
  const version = stamp(
    ...[about, picked.name, picked.repo, adds],
    ...[
      workers,
      pools,
      waiting.map(({ issue, version, labels }) => [
        version,
        labels,
        issue.identifier,
        issue.labels,
        issue.waitsFor,
      ]),
      ...(ownerOnly ? ["owner only"] : []),
    ],
    ...(destinations.length === 0
      ? []
      : [
          destinations
            .map(({ environment, capacity }) => [environment, capacity])
            .sort(),
        ]),
  );
  return {
    picked,
    adds,
    settings,
    waiting,
    version,
    pools,
    usesFleet: destinations.length > 0,
    ownerOnly,
  };
}

/** The owner's models in their order, as the page names them. While nobody can ask where they run, each is only its ID. */
async function shownPools(
  userId: string,
  pools: NonNullable<Awaited<ReturnType<typeof planOf>>>["pools"],
): Promise<PlanToStart["pools"]> {
  const offers = await workersOf(userId)
    .models()
    .catch(() => undefined);
  const describe = (id: string, effort: string): PlanModel => {
    const model = offers?.find((one) => one.id === id);
    if (!model) return { name: id };
    const { name, provider, efforts } = model;
    return { id, name, provider, ...(efforts.includes(effort) && { effort }) };
  };
  return pools.map(({ name, members }) => ({
    name,
    models: members.map(({ model, effort }) => describe(model, effort)),
  }));
}

/**
 * "Start this plan?" One yes is for every task of it, each with the text that
 * was shown. For a project that isn't in the queue yet, the same yes puts it
 * there with the repo that was shown. A text, a name or a repo that changes
 * while it waits makes it another question.
 */
export const startPlan: DecisionKind<PlanToStart> = {
  keepHistory: true,
  async show(asked) {
    const now = await planOf(asked);
    if (!now) return undefined;
    const pinned = (
      asked.context as { pinned?: Shown<PlanToStart> } | undefined
    )?.pinned;
    if (pinned?.details) {
      const changed = pinned.version !== now.version;
      const off =
        !now.adds && (await reposOff(asked.userId))(pinned.details.repo);
      return {
        ...pinned,
        ...(now.ownerOnly && { ownerOnly: true }),
        ...(changed && { blocksYes: true, replacementVersion: now.version }),
        details: {
          ...pinned.details,
          ...(changed && { needsReplacement: true }),
          ...(off && { isRepoOff: true }),
        },
      };
    }
    const {
      picked,
      adds,
      settings,
      waiting,
      version,
      pools,
      usesFleet,
      ownerOnly,
    } = now;
    const tasks = waiting.map(({ issue, labels }) => ({
      ...{ task: issue.identifier, title: issue.title },
      ...{ text: issue.description, after: issue.waitsFor },
      labels: labelChips(labels.linear, labels.routing),
      ...(primaryOnly(issue) && { primaryOnly: true }),
    }));
    const isOff = !adds && (await reposOff(asked.userId))(picked.repo);
    // Before an answer this is the request's encrypted context. After an
    // answer it may be the snapshot already shown to the owner.
    const context = asked.context as
      | { brief?: PlanBrief; details?: PlanToStart }
      | undefined;
    const brief = context?.brief ?? context?.details?.brief;
    const details = {
      ...(brief && { brief }),
      ...(context?.details?.supersedes && {
        supersedes: context.details.supersedes,
      }),
      ...{ plan: picked.name, repo: picked.repo, adds },
      ...(isOff && { isRepoOff: true }),
      ...{ workers: settings.workers, tasks },
      ...(usesFleet && { usesFleet }),
      pools: await shownPools(asked.userId, pools),
    };
    // The project's name is Linear's, so it's in the details and not here.
    return {
      title: "Start this plan?",
      line: "Plan",
      version,
      details,
      ...(ownerOnly && { ownerOnly }),
    };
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
    if (now.ownerOnly && delegated) {
      throw new NotAgain(
        "Only the owner can approve tasks added by workers.",
        "ours",
      );
    }
    const texts = waiting.map(({ issue, version, labels }) => ({
      ...{ issueId: issue.id, version, labels },
      plan: picked.id,
      approvedBy: delegated?.agentName,
    }));
    // In one step, and only while the queue is as they saw it.
    const isSaved = await savePlan(
      asked.userId,
      { ...picked, adds },
      texts,
      new Date(),
      [],
      now.settings.taskEdit?.id,
    );
    if (!isSaved) throw changedSince("This plan");
    lookSoon(asked.userId);
    return { line: "The queue has the approved task texts and labels" };
  },

  // The tasks go on waiting, and anybody can ask again. Nothing was saved for a project that isn't in the queue.
  no: async () => undefined,
};

/** What the owner sees of a run that needs them: which task, and what each worker said. */
export interface RunWords {
  readonly task: string;
  readonly taskText?: string;
  /** The approval whose answer this worker update followed. */
  readonly approvalId?: string;
  /** In the order of the tries. The words are the worker's, and nobody approved them. */
  readonly tries: readonly { readonly model: string; readonly words: string }[];
  /** The combined findings already saved for a review from before pool routing. */
  readonly savedFindings?: string;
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
const lastWrongs = async (run: Run) =>
  (await sentBackWrongs(run)).slice(-MOST_TRIES);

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
  const wrongs = isReaders ? await lastWrongs(run) : [];
  const firstLine = run.question?.split("\n")[0]?.slice(0, 500);
  const text = withOriginalContext(
    [
      ...(isReaders
        ? [
            "A second reader found something wrong with your pull request again. What both readers found is at the end.",
          ]
        : []),
      said,
      ...(!isReaders
        ? [
            `${firstLine ? `This answer is for the question beginning ${JSON.stringify(firstLine)}. ` : ""}The owner has seen nothing you wrote after that question. If anything is still open, send the whole question using the question report.`,
          ]
        : []),
      run.reads ? NEVER : WORKER_RULES,
      `Task context:\n${context}`,
    ],
    isReaders ? readersWords("") : "Original question from this run:\n",
    wrongs.length ? foundByEach(wrongs) : (run.question ?? ""),
  );
  const now = new Date();
  const going = {
    state: "works",
    heardAt: now,
    toldAt: null,
    lastWords: SENDING,
    workerTurn: sendingAnswer(),
  } as const;
  if (!(await resumeInPlace(run, going))) {
    const current = await findRun(userId, about);
    if (current?.answerDecisionId === id) return undefined;
    if (
      current?.state !== "asks" ||
      requestOf(current) !== undefined ||
      !isOfKind(current, kind) ||
      versionOfQuestion(current) !== version
    ) {
      throw new NoLongerWaiting(changedSince("What it asks").message);
    }
    if (delegated && delegated.agentId === current.agentId) {
      throw new NotAgain(
        "You can't answer a request you made yourself.",
        "ours",
      );
    }
    throw new NotNow(
      "The worker's machine has no place for it right now. Your answer can be sent when a place opens.",
    );
  }
  const claim = {
    workerRun: run.workerRun,
    lastWords: going.lastWords,
    heardAt: now,
    sealedQuestion: run.sealedQuestion,
  };
  try {
    if (!(await deliverAnswer({ ...run, ...going }, id, text))) {
      throw new NoLongerWaiting();
    }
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
        workerTurn: run.workerTurn,
      } as const;
      if (!(await changeRun(run, ["works"], before, claim))) {
        if (await changeRun(run, RUN_STATES, { lastWords: null }, claim))
          lookSoon(userId);
        throw new NoLongerWaiting();
      }
      throw error;
    }
  }
  // Keep the delivery receipt across reports. A new question replaces the reply.
  await changeRun(
    run,
    RUN_STATES,
    {
      lastWords: null,
      answerDecisionId: id,
      answer,
      answerAgent: answerAgent ?? null,
    },
    claim,
  );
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
  keepHistory: true,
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
  const yes = (await approvals(userId, [about])).get(about);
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
      line: "Raise its difficulty or split the work into smaller tasks.",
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
    const [delegated] = await delegatedAnswers(asked.userId, asked.id);
    // After every try so far, also in the same millisecond: none of them counts for the new ones.
    const last = now.tries.at(-1)?.endedAt?.getTime() ?? 0;
    const at = new Date(Math.max(Date.now(), last + 1));
    if (
      !(await grantTaskRetry(
        asked.userId,
        now.yes,
        at,
        delegated?.agentName ?? null,
      ))
    ) {
      throw changedSince("The task");
    }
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
  keepHistory: true,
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
      details: {
        task: run.task,
        taskText: await contextOf(run),
        tries,
        ...(tries.length === 0 &&
          run.question && { savedFindings: run.question }),
      },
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
 * The main branch's checks failed after a merge. Nothing of that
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
 * deploy, or one for a task that a worker added. The owner's yes is their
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
    await stopAndWithdraw(run, new Date(), () => putBack(userId, run.issueId));
    lookSoon(userId);
    return undefined;
  },
};

const pauseSnapshot = z.object({
  title: z.string(),
  words: z.string(),
  version: z.string(),
});

// The waiting decision itself holds the task. Only the owner's yes ends it.
// Keep the original request readable even after Linear edits or a project move.
export const taskPaused: DecisionKind = {
  ownerOnly: true,
  keepHistory: true,
  async show({ context }) {
    return pauseSnapshot.parse(context);
  },
  async yes({ userId }) {
    lookSoon(userId);
    return { line: "The task can start when the queue is ready" };
  },
};
