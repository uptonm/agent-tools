import { MachineCordoned } from "@agent-tools/internal";
import {
  type Job,
  NotSure,
  type WorkerNow,
  type Workers,
} from "../apps/mcp/workers/workers";

/** What a test can say about a run. */
export type Now = Omit<WorkerNow, "link">;

interface Run extends Now {
  readonly job: Job;
  /** What was written to it since it started. */
  readonly written: readonly string[];
}

/**
 * Workers that nobody runs, for the tests of whatever uses them. They only do
 * what a test says, and know nothing of T3 Code. `workers.test.ts` holds them
 * to the same as the real ones.
 */
export function pretendWorkers() {
  const runs = new Map<string, Run>();
  const state = {
    runs,
    losesAnswers: false,
    blockedMachines: [] as string[],
    cordonedFor: (_job: Job): readonly string[] | undefined => undefined,
  };
  const runOf = (id: string) => {
    const run = runs.get(id);
    if (!run) throw new Error(`Nobody runs ${id} any more.`);
    return run;
  };
  const answer = () => {
    if (state.losesAnswers) throw new NotSure();
  };

  const workers: Workers & { blockedMachines(): Promise<readonly string[]> } = {
    async start(job) {
      const id = `run-${job.requestId}`;
      const cordoned = state.cordonedFor(job);
      if (cordoned) throw new MachineCordoned(cordoned);
      const { models } = workers;
      if (!(await models()).some((model) => model.id === job.model)) {
        throw new Error("There's no such model.");
      }
      if (!runs.has(id)) runs.set(id, { job, written: [], state: "works" });
      answer();
      return id;
    },
    async findStart({ requestId }) {
      const id = `run-${requestId}`;
      return runs.has(id) ? id : undefined;
    },
    async look(id) {
      const { job, written, ...now } = runs.get(id) ?? { state: "gone" };
      return { ...now, link: `https://workers.example.com/${id}` };
    },
    async write(id, text) {
      const { job, written, lastMessage } = runOf(id);
      runs.set(id, {
        ...{ job, written: [...written, text], state: "works" },
        ...(lastMessage && { lastMessage }),
      });
      answer();
    },
    async stop(id) {
      const run = runs.get(id);
      if (run?.state === "works" || run?.state === "asks") {
        runs.set(id, { ...run, state: "stopped" });
      }
      answer();
    },
    models: async () => [
      {
        ...{ id: "big", name: "The big one", provider: "Acme" },
        efforts: ["low", "high", "xhigh"],
      },
      // Without a choice, as some have none.
      { id: "small", name: "The small one", provider: "Acme", efforts: [] },
    ],
    blockedMachines: async () => state.blockedMachines,
  };

  return {
    ...{ state, workers },
    /** Says how a run is doing from now on. */
    set(id: string, now: Now) {
      const { job, written } = runOf(id);
      runs.set(id, { job, written, ...now });
    },
  };
}
