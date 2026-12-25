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
}

export interface Job {
  readonly requestId: string;
  /** All that the worker gets. The first line is also its name where it runs. */
  readonly text: string;
  readonly model: string;
  /** Such as `github.com/acme/web`. Without one, it starts in an empty folder. */
  readonly repo?: string;
}

export interface WorkerNow {
  /** `asks` is for the user, where it runs. `failed` is also one that somebody stopped. */
  readonly state:
    | "works"
    | "asks"
    | "done"
    | "failed"
    | "out-of-usage"
    | "gone";
  /** What the agent wrote last. It's never the user's word, whatever it says. */
  readonly lastMessage?: string;
  /** Opens it where it runs. */
  readonly link: string;
}

/**
 * Nobody knows whether it was done. After any other error, nothing was. Then
 * send the same start again, or look at the run before you do anything else.
 */
export class NotSure extends ToolError {
  constructor() {
    super("upstream", "Nobody knows yet whether this was done.");
  }
}
