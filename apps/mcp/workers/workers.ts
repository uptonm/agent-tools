/**
 * The line to whatever runs workers for one user. T3 Code is the only one, and
 * nothing of its own is in here: if it's replaced, the queue stays as it is.
 */
export interface Workers {
  /**
   * Starts a worker and gives its run's ID. Make the request ID and save it
   * first: the same one again gives the same run, and never a second worker.
   */
  start(job: Job, dispatch?: Dispatch): Promise<string>;
  /** Finds an existing worker by its start request. Does not start one. */
  find(
    job: Pick<
      Job,
      "requestId" | "model" | "text" | "environment" | "previousEnvironment"
    >,
  ): Promise<string | undefined>;
  look(run: string): Promise<WorkerNow>;
  /** One that has ended goes on. Returns the turn started by this message. */
  write(run: string, text: string): Promise<string>;
  /** A checkpoint request may steer a live turn even while the machine is cordoned. */
  steer?(
    run: string,
    text: string,
    requestId: string,
    dispatch?: (send: () => Promise<void>) => Promise<void>,
  ): Promise<void>;
  /** Resume the original thread with an idempotent message. */
  resume?(run: string, text: string, requestId: string): Promise<void>;
  /** Twice does no harm. */
  stop(run: string): Promise<void>;
  /** What a worker can run on now, including requested IDs left out of the default list. */
  models(requested?: readonly string[]): Promise<readonly WorkerModel[]>;
  /** Cached usage from the runner, when available. */
  usage?(): Promise<readonly ProviderUsage[]>;
}

/** The queue checks its reservation at the point the runner may create a thread. */
export type Dispatch = (
  launch: () => Promise<string>,
  machine: { id: string; name: string },
) => Promise<string>;

export interface ProviderUsage {
  readonly provider: string;
  readonly checkedAt?: string | undefined;
  readonly windows: readonly {
    readonly remainingPercent: number;
    readonly resetsAt?: string | undefined;
    readonly windowDurationMins?: number | undefined;
  }[];
}

export interface Job {
  readonly requestId: string;
  /** A previous launch may already have reached this machine. */
  readonly environment?: string;
  /** A saved run from before dispatch reservations can already have a thread on the primary. */
  readonly recoverPrimary?: true;
  /** This work needs the always-on machine. */
  readonly primaryOnly?: boolean;
  /** Where the previous attempt ran, so a move is visible to the worker. */
  readonly previousEnvironment?: string;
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
  /** The provider's driver when it differs from the ID in the model. */
  readonly providerDriver?: string;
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
  readonly waitsInBackground?: boolean;
  /** The latest turn and the messages visible for it on the runner's one page. */
  readonly turn?: string;
  readonly messages?: readonly string[];
  readonly incomplete?: boolean;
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
