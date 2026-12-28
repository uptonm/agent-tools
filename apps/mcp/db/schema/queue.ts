import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  json,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { time } from "./time";

/** A Linear project that the owner picked: the queue only takes tasks from these. */
export interface Picked {
  /** Linear's ID of the project. */
  readonly id: string;
  /** Its name when they picked it. Workers get this one, and never Linear's current one. */
  readonly name: string;
  /** Where its workers start, such as `github.com/acme/web`. */
  readonly repo: string;
}

export type Difficulty = "Light" | "Standard" | "Hard";

export interface TaskRouting {
  readonly difficulty: Difficulty;
  readonly risk: "Routine" | "Sensitive";
  readonly raisedByScan: boolean;
}

export interface ModelChoice {
  readonly pool: PoolName;
  readonly model: string;
  readonly family: "claude" | "codex" | "gemini" | "xai";
  readonly effort: string | null;
  readonly reason: "order" | "headroom" | "retry";
}

export type PoolName = Difficulty | TaskRouting["risk"];

export interface PoolMember {
  /** The worker runner's provider/model ID. */
  readonly model: string;
  readonly effort: string;
}

export type ModelPools = Readonly<Record<PoolName, readonly PoolMember[]>>;

interface RunRouting extends TaskRouting {
  readonly choice?: ModelChoice;
}

export interface TaskLabelState {
  /** The highest Linear labels seen since the last owner approval. */
  readonly linear: {
    readonly difficulty: Difficulty | null;
    readonly sensitive: boolean;
  };
  readonly routing: TaskRouting;
  /** The difficulty the owner approved in place of a higher one for this text. */
  readonly ownerDifficulty?: Difficulty | undefined;
  /** The owner approved removing Sensitive from this exact task text. */
  readonly ownerRoutine: boolean;
}

/** What the owner set for the queue. One row each. */
export const queueSettings = pgTable("queue_settings", {
  userId: text("user_id").primaryKey(),
  /** Changes on both sides of a Linear task edit. An interrupted write holds its task past the host timeout. */
  taskEdit: json("task_edit").$type<{
    id: string;
    pending: { id: string; issueId: string; until: number }[];
  }>(),
  /** How many workers run at once. The rest waits in line. */
  workers: integer("workers").notNull(),
  /** The models' IDs, in the order that they're tried in. */
  models: json("models").$type<readonly string[]>().notNull(),
  /** How hard a model thinks, by its ID, where they picked something else than high. */
  efforts: json("efforts")
    .$type<Readonly<Record<string, string>>>()
    .notNull()
    .default({}),
  pools: json("pools").$type<ModelPools>(),
  projects: json("projects").$type<readonly Picked[]>().notNull(),
  /** Open issues explicitly removed from dispatch, even across Linear refreshes. */
  dequeued: jsonb("dequeued").$type<readonly string[]>(),
  /** Stable Linear IDs, first to last. Reservations and retries retain their slots. */
  dispatchOrder: jsonb("dispatch_order").$type<readonly string[]>(),
  /** Why the last scheduler pass skipped each waiting issue. */
  skipped: jsonb("skipped").$type<Record<string, string>>(),
  /** When they were told that the queue runs low. Emptied once there's work again. */
  toldLowAt: time("told_low_at"),
  /** Since when nothing more can start by itself: the queue is low, or has no model. The net doesn't look then. */
  restsSince: time("rests_since"),
});

/**
 * The owner's yes to a task, for the exact text that it had. A task starts
 * only while Linear still has that text, whoever changed it since.
 */
export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    /** Linear's own ID of the issue. */
    issueId: text("issue_id").notNull(),
    /** Says which text the yes is for. `queue/text.ts` makes it. */
    version: text("version").notNull(),
    /** The text version travels with the labels, including across a rollback to an app that only updates version. */
    labels: json("labels").$type<{
      readonly version: string;
      readonly state: TaskLabelState;
    }>(),
    /** Linear's ID of the project that it was in. In another one, the yes doesn't count. */
    plan: text("plan").notNull(),
    approvedAt: time("approved_at").notNull(),
    /** The owner put this exact approval at the head of the line. */
    startNow: jsonb("start_now").$type<{ version: string; at: string }>(),
    /** The name of the agent that approved this task for the owner. */
    encryptedApprovedBy: text("encrypted_approved_by"),
    /** Who granted extra tries, when this approval has been retried. */
    encryptedRetryBy: text("encrypted_retry_by"),
    /** The run whose worker added it, inside its own plan. Null when the owner said yes themselves. */
    addedByRunId: uuid("added_by_run_id"),
  },
  (table) => [uniqueIndex().on(table.userId, table.issueId)],
);

/** Worker provenance is recorded before the Linear issue exists, independently of approval. */
export const workerTaskOrigins = pgTable(
  "worker_task_origins",
  {
    userId: text("user_id").notNull(),
    issueId: text("issue_id").notNull(),
    runId: uuid("run_id").notNull(),
  },
  (table) => [uniqueIndex().on(table.userId, table.issueId)],
);

/** Historical approvals survive replacing or withdrawing the current approval. */
export const queueAdmissions = pgTable(
  "queue_admissions",
  {
    userId: text("user_id").notNull(),
    issueId: text("issue_id").notNull(),
    version: text("version").notNull(),
    repo: text("repo").notNull(),
    approvedAt: time("approved_at").notNull(),
    queuedAt: time("queued_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.approvedAt, table.issueId] }),
  ],
);

/** Latest scheduler observation in each UTC quarter-hour. */
export const queuePressure = pgTable(
  "queue_pressure",
  {
    userId: text("user_id").notNull(),
    bucket: time("bucket").notNull(),
    at: time("at").notNull(),
    machine: integer("machine").notNull(),
    model: integer("model").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.bucket] })],
);

/**
 * `waits` until its worker is known to run. The others up to `reverting` have
 * no worker, except `handoff` while the queue stops the old builder.
 * `asks` waits for the owner's answer, `reported` for a report to reach Linear,
 * `read` for a second reader,
 * `merging` for the checks of the commit that the reader found fine, and
 * `merged` for the checks of the main branch after the queue's merge.
 * `landing` is noted before GitHub is asked to merge, and `reverting` before
 * it's asked to take that merge back: the one look that noted it asks, and no
 * other ever does. From `landing` on, a run is the queue's to finish, and no
 * Stop ends it.
 */
export type RunState =
  | (
      | "waits"
      | "works"
      | "asks"
      | "handoff"
      | "reported"
      | "checkpoint"
      | "read"
      | "merging"
    )
  | ("landing" | "merged" | "reverting")
  | ("done" | "failed" | "stopped");

/**
 * What became of a run's merge, which keeps its plan paused until the owner
 * says to go on. The main branch's checks failed after it, and the queue took it back, or didn't:
 * they hadn't passed before it, something was merged after it, they couldn't
 * be run again, it touches `.github`, so only the owner takes it back, or
 * GitHub couldn't make the revert. Or nobody knows, because the look that
 * asked for the revert never noted its end.
 */
export type Stops =
  | ("taken back" | "red before" | "merged after" | "not run again")
  | ("only yours" | "no revert" | "not known");

/** What the queue knows about the worker's turn, independently of its words. */
export type WorkerTurn =
  | { readonly kind: "question" }
  | { readonly kind: "sending"; readonly id: string }
  | {
      readonly kind: "answer";
      readonly id: string;
      readonly approvalId: string;
    }
  | {
      readonly kind: "watching" | "reminding" | "reminded" | "quiet";
      readonly id: string;
      readonly approvalId?: string;
      readonly retryTurn?: string;
      readonly firstIsUpdate?: boolean;
      readonly before?: string;
    };

/** One try of one worker at one task, or one read of that try's pull request. */
export const runs = pgTable(
  "runs",
  {
    /** Also what the worker is started with, and what it reports with. */
    id: uuid("id").primaryKey(),
    userId: text("user_id").notNull(),
    agentId: uuid("agent_id"),
    issueId: text("issue_id").notNull(),
    /** Linear's name for the issue, such as ENG-12. */
    task: text("task").notNull(),
    plan: text("plan").notNull(),
    /** Which try of the task this is, from 1. */
    attempt: integer("attempt").notNull(),
    model: text("model").notNull(),
    primaryOnly: boolean("primary_only").notNull().default(false),
    runPausedAt: time("run_paused_at"),
    afterCheckpoint: text("after_checkpoint").$type<"requeue" | "dequeue">(),
    checkpointAskedAt: time("checkpoint_asked_at"),
    checkpointBranch: text("checkpoint_branch"),
    checkpointCommit: text("checkpoint_commit"),
    checkpointedAt: time("checkpointed_at"),
    resumedAt: time("resumed_at"),
    previousEnvironment: text("previous_environment"),
    /** Routing as picked for this run, including any raise from its worker. */
    routing: json("routing").$type<RunRouting>(),
    /** What the runner calls it. Only this table says it: never a caller, a page or an address. */
    workerRun: text("worker_run"),
    // One run per launch. A retry or reader has its own row, even if the
    // same thread is explicitly associated with another task.
    session: jsonb("session").$type<{
      environmentId: string;
      threadId: string;
      url: string;
      machine: string;
    }>(),
    fixingAt: time("fixing_at"),
    /** The destination of a launch that might already have been sent. */
    startEnvironment: text("start_environment"),
    /** Admitted launches without a definite refusal. Null for runs from before reservations. */
    pendingLaunches: integer("pending_launches"),
    /** The latest admission time, also used to recognize a reservation after a thread lookup. */
    startAdmittedAt: time("start_admitted_at"),
    /** Destinations that blocked the last launch. An unsent start gives up its worker place. */
    cordonedMachines: text("cordoned_machines").array(),
    /** A temporary refusal left the run unsent and its worker place free. */
    startDeferred: boolean("start_deferred").notNull().default(false),
    state: text("state").$type<RunState>().notNull(),
    /** The text that the owner said yes to, as the worker got it. */
    encryptedText: text("encrypted_text").notNull(),
    version: text("version").notNull(),
    /** What the worker asked the owner last, or said last when it ended without a report. An agent's words. */
    encryptedQuestion: text("encrypted_question"),
    /** The owner's own sentence to that. */
    encryptedAnswer: text("encrypted_answer"),
    /** Who answered for the owner, if they delegated this answer. */
    encryptedAnswerAgent: text("encrypted_answer_agent"),
    /** The last reply sent to the worker, including a send with an unknown result. A new question keeps it. */
    answerDecisionId: uuid("answer_decision_id"),
    /** The worker's last report: what's done, what's left, what didn't work. An agent's words. */
    encryptedReport: text("encrypted_report"),
    pullRequest: text("pull_request"),
    /** With a second reader: the run whose pull request it reads. Null for the task's own worker. */
    reads: uuid("reads"),
    /**
     * The run whose worker added this task, when the owner never said yes to
     * its text themselves. Noted at the start: by the merge, that yes can be
     * gone or replaced. The queue doesn't merge such a task by itself.
     */
    addedBy: uuid("added_by"),
    /** When taking the plan out withdrew this run's approval. */
    approvalWithdrawnAt: time("approval_withdrawn_at"),
    /**
     * The queue's own note, from GitHub and never from a worker. A reader's:
     * the head that it was started on. Its "fine" counts for that one only.
     * While `merging`: that same commit, and the merge names it. While
     * `merged`: the commit that the merge made on the main branch.
     */
    commit: text("commit"),
    /** What became of its merge, when the main branch's checks failed after it. It stays, for the next try of the task. */
    stops: text("stops").$type<Stops>(),
    /** When the owner said to go on after that. Until then, its plan is paused. */
    wentOnAt: time("went_on_at"),
    /** With a model that ran out of usage: when it has some again. Until then, no run starts with that model. */
    modelBackAt: time("model_back_at"),
    /**
     * Stands for what the worker wrote last, and when that was first seen. An
     * hour of the same is silence. While `merging`: for GitHub's last no to
     * the merge, and since when it waits. While `landing`, `merged` and
     * `reverting`: when that began.
     */
    lastWords: text("last_words"),
    workerTurn: jsonb("worker_turn").$type<WorkerTurn>(),
    /** While a builder waits, a start was sent or its answer is still uncertain. */
    heardAt: time("heard_at"),
    /**
     * When the owner was told that it's quiet, that it asks where it runs, or
     * that its pull request has no checks. With a reader that's over: when
     * what it found was carried out, which happens once.
     */
    toldAt: time("told_at"),
    createdAt: time("created_at").notNull().defaultNow(),
    /** When Linear heard that it's started. A run without a worker yet is sent again from then on. */
    startedAt: time("started_at"),
    /** The approval used to reserve this builder. Older runs have no receipt. */
    taskApprovedAt: time("task_approved_at"),
    /** First confirmation that a builder has a worker, independent of Linear. */
    pickedUpAt: time("picked_up_at"),
    endedAt: time("ended_at"),
  },
  (table) => [
    // A task has one run at a time, and that run one reader.
    uniqueIndex("runs_open_task")
      .on(table.userId, table.issueId, sql`(${table.reads} is not null)`)
      .where(sql`${table.endedAt} is null`),
    index().on(table.userId, table.endedAt),
  ],
);
