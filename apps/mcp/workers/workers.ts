import { ToolError } from "@agent-tools/internal";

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
  look(run: string): Promise<WorkerNow>;
  /** One that has ended goes on, and still knows all that it did. */
  write(run: string, text: string): Promise<void>;
  /** Twice does no harm. */
  stop(run: string): Promise<void>;
  /** What a worker can run on right now, for the user to pick from. */
  models(): Promise<readonly WorkerModel[]>;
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
  /** Such as `github.com/acme/web`. Without one, it starts in an empty folder. */
  readonly repo?: string;
}

export interface WorkerModel {
  readonly id: string;
  readonly name: string;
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
  /** Opens it where it runs. */
  readonly link: string;
}

/**
 * Nobody knows whether it was done. So send the same start again, or look at
 * the run before you do anything else. After any other error, nothing was done.
 */
export class NotSure extends ToolError {
  constructor() {
    super("upstream", "Nobody knows yet whether this was done.");
  }
}
