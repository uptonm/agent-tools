import { MachineCordoned, ToolError } from "@agent-tools/internal";
import {
  type Job,
  NotSure,
  type ProviderUsage,
  type WorkerNow,
  type Workers,
} from "../apps/mcp/workers/workers";

export const SONNET = "claudeAgent/claude-sonnet-5-6";
export const SOL = "codex/gpt-6.2-sol";
export const OPUS = "claudeAgent/claude-opus-5-6";
export const ASTRA = "codex/gpt-6.3-astra";
export const NEON = "antigravity/gemini-neon";
export const HAIKU = "claudeAgent/claude-haiku-5-5";
export const GROK = "xai/grok-4.7";

const efforts = ["low", "medium", "high", "xhigh"];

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
    usage: [] as ProviderUsage[],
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
    async start(job, dispatch = (launch) => launch()) {
      const id = `fake/run-${job.requestId}`;
      const cordoned = state.cordonedFor(job);
      if (cordoned) throw new MachineCordoned(cordoned);
      const { models } = workers;
      if (!(await models()).some((model) => model.id === job.model)) {
        throw new Error("There's no such model.");
      }
      const thread = await dispatch(
        async () => {
          if (!runs.has(id)) runs.set(id, { job, written: [], state: "works" });
          answer();
          return `run-${job.requestId}`;
        },
        { id: "fake", name: "Test machine" },
      );
      return `fake/${thread}`;
    },
    async find({ requestId, model, text }) {
      const id = `fake/run-${requestId}`;
      const found = runs.get(id);
      if (!found) return undefined;
      if (found.job.model !== model || found.job.text !== text) {
        throw new ToolError(
          "invalid_input",
          "The launch doesn't match the worker.",
        );
      }
      return id;
    },
    async look(id) {
      const { job, written, ...now } = runs.get(id) ?? { state: "gone" };
      return { ...now, link: `https://workers.example.com/${id}` };
    },
    async write(id, text) {
      const { job, written, lastMessage } = runOf(id);
      const turn = `turn-${written.length + 2}`;
      runs.set(id, {
        ...{ job, written: [...written, text], state: "works" },
        turn,
        ...(lastMessage && { lastMessage }),
      });
      answer();
      return turn;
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
        ...{ id: SONNET, name: "Claude Sonnet", provider: "Claude" },
        efforts,
      },
      { id: SOL, name: "GPT Sol", provider: "Codex", efforts },
      { id: OPUS, name: "Claude Opus", provider: "Claude", efforts },
      { id: ASTRA, name: "GPT Astra", provider: "Codex", efforts },
    ],
    blockedMachines: async () => state.blockedMachines,
    usage: async () => state.usage,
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
