/**
 * The line to whatever runs workers for one user. T3 Code is the only one, and
 * nothing of its own is in here: if it's replaced, the queue stays as it is.
 */
export interface Workers {
  /**
   * Starts a worker and gives its run's ID. Make the request ID and save it
   * first: the same one again gives the same run, and never a second worker.
   */
  start(job: Job): Promise<string>;
  look(run: string, history?: WorkerHistory): Promise<WorkerNow>;
  /** One that has ended goes on. Returns the turn started by this message. */
  write(run: string, text: string): Promise<string>;
  /** Twice does no harm. */
  stop(run: string): Promise<void>;
  /** What a worker can run on right now, for the user to pick from. */
  models(): Promise<readonly WorkerModel[]>;
}

/** For decisions, read all messages after the last turn that was handled. */
export interface WorkerHistory {
  readonly afterTurn?: string | undefined;
  readonly since?: Date | undefined;
  readonly onlyCurrentTurn?: true;
}

export interface Job {
  readonly requestId: string;
  /**
   * All that the worker gets. The first line is also its name where it runs.
   * It starts from the repo's default branch, so to go on with somebody's
   * work, the text has to name the branch of that.
   */
  readonly text: string;
  /** The ID of one of `models`. */
  readonly model: string;
  /** How hard it thinks: one of that model's `efforts`. One that it doesn't have is left out, and it starts with its own default. */
  readonly effort?: string;
  /** Such as `github.com/acme/web`. Without one, it starts in an empty folder. */
  readonly repo?: string;
}

export interface WorkerModel {
  readonly id: string;
  readonly name: string;
  /** Whose it is where it runs, such as "Claude". Two of them can have a model with the same name. */
  readonly provider: string;
  /** How hard it can think, from the least to the most, such as "high". Empty when there's no choice. */
  readonly efforts: readonly string[];
}

export interface WorkerNow {
  /** `asks` is for the user, where it runs. `stopped` is by somebody, here or there, and no failure. */
  readonly state:
    | "works"
    | "asks"
    | "done"
    | "failed"
    | "stopped"
    | "out-of-usage"
    | "gone";
  /** With `out-of-usage`: when there's some again. Left out when nobody said it for sure. */
  readonly backAt?: Date;
  /** What the agent wrote last. It's never the user's word, whatever it says. */
  readonly lastMessage?: string;
  /** The latest turn, and the turn that produced lastMessage if known. */
  readonly turn?: string;
  readonly messageTurn?: string;
  /** Other assistant messages in the history that was requested, in the order they were written. */
  readonly earlierMessages?: readonly string[];
  /** Some of the completed turn's words may be missing. */
  readonly messageTruncated?: boolean;
  /** The runner will wake the worker for a watched pull request. */
  readonly isWatching?: boolean;
  /** Opens it where it runs. */
  readonly link: string;
}

/**
 * Nobody knows whether it was done. So send the same start again, or look at
 * the run before you do anything else. After any other error, nothing was done.
 */
export { NotSure } from "@agent-tools/internal";
