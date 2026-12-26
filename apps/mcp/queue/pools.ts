import type { ModelPools, PoolMember, PoolName, Settings } from "../db/queue";
import { effortOf } from "./effort";
import { eligibleInPool } from "./selection";

const haiku = "claudeAgent/claude-haiku-5-5";
const sonnet = "claudeAgent/claude-sonnet-5-6";
const opus = "claudeAgent/claude-opus-5-6";
const fable = "claudeAgent/claude-fable-5-2";
const sol = "codex/gpt-6.2-sol";
const astra = "codex/gpt-6.3-astra";
const grok = "xai/grok-4.7";
const neon = "antigravity/gemini-neon";

const withEffort = (effort: string, ...models: string[]): PoolMember[] =>
  models.map((model) => ({ model, effort }));

export const DEFAULT_POOLS: ModelPools = {
  Light: withEffort("low", haiku, grok, neon, sonnet),
  Standard: withEffort("medium", sonnet, sol, grok, neon),
  Hard: [
    ...withEffort("medium", opus, astra, fable),
    ...withEffort("high", neon),
  ],
  Routine: withEffort("medium", sonnet, sol, neon, grok),
  Sensitive: withEffort("high", opus, astra, fable),
};

export function modelPools(
  settings: Pick<Settings, "pools" | "models" | "efforts">,
): ModelPools {
  if (settings.pools) return settings.pools;
  const membersOf = (pool: PoolName) =>
    settings.models
      .filter((model) => eligibleInPool(model, pool))
      .map((model) => ({ model, effort: effortOf(settings, model) }));
  return {
    Light: membersOf("Light"),
    Standard: membersOf("Standard"),
    Hard: membersOf("Hard"),
    Routine: membersOf("Routine"),
    Sensitive: membersOf("Sensitive"),
  };
}
