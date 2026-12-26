import type { ModelPools, PoolMember, PoolName, Settings } from "../db/queue";
import type { WorkerModel } from "../workers/workers";
import { effortOf } from "./effort";
import { eligibleInPool, familyOf, providerOf } from "./selection";

const haiku = "claudeAgent/claude-haiku-5-5";
const sonnet = "claudeAgent/claude-sonnet-5-6";
const opus = "claudeAgent/claude-opus-5-6";
const fable = "claudeAgent/claude-fable-5-2";
const sol = "codex/gpt-6.2-sol";
const astra = "codex/gpt-6.3-astra";
const grok = "xai/grok-4.7";
const neon = "antigravity/gemini-neon";

/** Names for the starting choices, also when T3 Code can't be reached. */
export const SEED_MODELS: readonly WorkerModel[] = [
  { id: haiku, name: "Haiku", provider: "Claude", efforts: [] },
  { id: sonnet, name: "Sonnet 5.6", provider: "Claude", efforts: [] },
  { id: opus, name: "Opus 5.6", provider: "Claude", efforts: [] },
  { id: fable, name: "Fable 5.2", provider: "Claude", efforts: [] },
  { id: sol, name: "GPT-6.2 Sol", provider: "Codex", efforts: [] },
  { id: astra, name: "GPT-6.3 Astra", provider: "Codex", efforts: [] },
  { id: grok, name: "Grok 4.7", provider: "xAI", efforts: [] },
  { id: neon, name: "Gemini Neon", provider: "Antigravity", efforts: [] },
];

export const BUILDER_POOLS = ["Light", "Standard", "Hard"] as const;
export const REVIEWER_POOLS = ["Routine", "Sensitive"] as const;
export const POOL_NAMES = [...BUILDER_POOLS, ...REVIEWER_POOLS] as const;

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

export type PoolChange =
  | { kind: "add"; model: string; effort: string }
  | { kind: "effort"; model: string; effort: string }
  | { kind: "replace"; model: string; withModel: string; effort: string }
  | { kind: "move"; model: string; to: "up" | "down" }
  | { kind: "reorder"; model: string; beside: string; side: "before" | "after" }
  | { kind: "remove"; model: string };

/** Change a model by its ID in the order as it stands. */
export function changePool(
  members: readonly PoolMember[],
  change: PoolChange,
): readonly PoolMember[] {
  const from = members.findIndex(({ model }) => model === change.model);
  if (change.kind === "add") {
    return from >= 0
      ? members
      : [...members, { model: change.model, effort: change.effort }];
  }
  if (from < 0) return members;
  if (change.kind === "remove") return members.filter((_, at) => at !== from);
  if (change.kind === "effort") {
    return members.map((entry, at) =>
      at === from ? { ...entry, effort: change.effort } : entry,
    );
  }
  if (change.kind === "replace") {
    if (members.some(({ model }) => model === change.withModel)) return members;
    return members.map((entry, at) =>
      at === from ? { model: change.withModel, effort: change.effort } : entry,
    );
  }
  if (change.kind === "reorder") {
    const entry = members[from];
    if (!entry || change.beside === change.model) return members;
    const others = members.filter(({ model }) => model !== change.model);
    const beside = others.findIndex(({ model }) => model === change.beside);
    if (beside < 0) return members;
    others.splice(beside + Number(change.side === "after"), 0, entry);
    return others;
  }
  const to = from + (change.to === "up" ? -1 : 1);
  const one = members[from];
  const other = members[to];
  if (!one || !other) return members;
  return members.map((entry, at) =>
    at === from ? other : at === to ? one : entry,
  );
}

export function poolProblem(pool: PoolName, members: readonly PoolMember[]) {
  const choices = new Set(members.map(({ model }) => model));
  if ([...choices].some((model) => !eligibleInPool(model, pool))) {
    return `Pick models that can be used in ${pool}.`;
  }
  if (choices.size < 3 || new Set([...choices].map(providerOf)).size < 2) {
    return `${pool} needs at least 3 models from 2 providers, so work keeps moving when one runs out.`;
  }
  if (pool === "Routine" || pool === "Sensitive") {
    const families = new Set([...choices].map(familyOf));
    if (families.size < 2) {
      return `${pool} needs models from at least 2 different families so a task can get an independent review.`;
    }
  }
}

export function startingEffort(
  pool: PoolName,
  { id, efforts }: Pick<WorkerModel, "id" | "efforts">,
) {
  const defaults = DEFAULT_POOLS[pool];
  const effort =
    defaults.find(({ model }) => model === id)?.effort ?? defaults[0]?.effort;
  return effort && efforts.includes(effort) ? effort : (efforts[0] ?? "");
}
