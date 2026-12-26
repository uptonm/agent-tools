import type { ModelChoice, PoolMember } from "../db/queue";
import type { ProviderUsage, WorkerModel } from "../workers/workers";

type Pool = ModelChoice["pool"];
type Family = ModelChoice["family"];

const models = [
  { family: "claude", match: /^claudehaiku55(?:$|\d{8}$)/, pools: ["Light"] },
  {
    family: "claude",
    match: /^claudesonnet56(?:$|\d{8}$)/,
    pools: ["Light", "Standard", "Routine"],
  },
  {
    family: "claude",
    match: /^claude(?:opus56|fable52)(?:$|\d{8}$)/,
    pools: ["Hard", "Sensitive"],
  },
  { family: "codex", match: /^gpt62sol$/, pools: ["Standard", "Routine"] },
  { family: "codex", match: /^gpt63astra$/, pools: ["Hard", "Sensitive"] },
  {
    family: "xai",
    match: /^grok47(?:$|\d)/,
    pools: ["Light", "Standard", "Routine"],
  },
  {
    family: "gemini",
    match: /^gemini.*neon/,
    pools: ["Light", "Standard", "Hard", "Routine"],
  },
] as const satisfies readonly {
  family: Family;
  match: RegExp;
  pools: readonly Pool[];
}[];

/** Use the model ID, not the owner's editable provider or model display name. */
function profile(id: string) {
  const model = id
    .slice(id.lastIndexOf("/") + 1)
    .toLowerCase()
    .replaceAll(/[^a-z0-9]/g, "");
  return models.find(({ match }) => match.test(model));
}

export const familyOf = (model: string) => profile(model)?.family;

const providerNames: Record<Family, string> = {
  claude: "Claude",
  codex: "Codex",
  xai: "xAI",
  gemini: "Gemini",
};

const DAY_MS = 86_400_000;
const CLAUDE_RESERVE = 20;
export const providerOf = (id: string) => id.split("/")[0] ?? id;

export interface SelectionInputs {
  readonly available: readonly WorkerModel[];
  readonly out: ReadonlyMap<string, Date>;
  readonly usage: readonly ProviderUsage[];
  readonly now: Date;
}

interface PickModel {
  readonly pool: Pool;
  readonly members: readonly PoolMember[];
  readonly inputs: SelectionInputs;
  readonly author?: string;
  readonly retry?:
    | ModelChoice
    | { readonly model: string; readonly effort: null };
}

export function eligibleReader(pool: Pool, author: string, reader: string) {
  const candidate = profile(reader);
  if (!candidate || !permits(candidate, pool)) return false;
  const builderFamily = authorFamily(author);
  if (!builderFamily) return providerOf(reader) !== providerOf(author);
  return (
    candidate.family !== builderFamily &&
    // Sol's routine reviews go to Sonnet or Gemini.
    !(
      pool === "Routine" &&
      builderFamily === "codex" &&
      candidate.family === "xai"
    )
  );
}

function permits(candidate: (typeof models)[number], pool: Pool) {
  const pools: readonly Pool[] = candidate.pools;
  return pools.includes(pool);
}

export function eligibleInPool(model: string, pool: Pool) {
  const candidate = profile(model);
  return candidate !== undefined && permits(candidate, pool);
}

/** Usage keys are provider drivers. Worker model IDs use a provider instance. */
function usageFamily(provider: string): Family | undefined {
  const key = provider.toLowerCase().replaceAll(/[^a-z]/g, "");
  if (key.startsWith("claude") || key.startsWith("anthropic")) return "claude";
  if (key.startsWith("codex") || key.startsWith("openai")) return "codex";
  if (key.startsWith("xai") || key.startsWith("grok")) return "xai";
  if (key.startsWith("antigravity") || key.startsWith("gemini"))
    return "gemini";
}

export const usageKey = (provider: string) =>
  usageFamily(provider) ?? provider.toLowerCase();

function* currentWindows(windows: ProviderUsage["windows"], now: Date) {
  for (const { remainingPercent, resetsAt } of windows) {
    const resetAt = resetsAt ? new Date(resetsAt) : undefined;
    if (!resetAt || resetAt > now) yield { remainingPercent, resetAt };
  }
}

/** The smallest percentage left across the provider's current usage windows. */
export function remainingUsage({
  usage,
  now,
}: Pick<SelectionInputs, "usage" | "now">) {
  const remaining = new Map<string, number>();
  for (const { provider, windows } of usage) {
    const key = usageKey(provider);
    for (const { remainingPercent } of currentWindows(windows, now)) {
      remaining.set(key, Math.min(remaining.get(key) ?? 100, remainingPercent));
    }
  }
  return remaining;
}

/** Older runs can have a recognized provider and a model outside the current pools. */
function authorFamily(model: string) {
  const name = model.slice(model.lastIndexOf("/") + 1);
  return (
    familyOf(model) ??
    usageFamily(providerOf(model)) ??
    (/^gpt[-\d]/i.test(name) ? "codex" : usageFamily(name))
  );
}

function blockedProviders(out: SelectionInputs["out"]) {
  const providers = new Map<string, Date>();
  for (const [model, resets] of out) {
    const provider = providerOf(model);
    if ((providers.get(provider)?.getTime() ?? 0) >= resets.getTime()) continue;
    providers.set(provider, resets);
  }
  return providers;
}

function headroom(family: Family, pool: Pool, { usage, now }: SelectionInputs) {
  const reserve =
    family === "claude" && pool !== "Hard" && pool !== "Sensitive"
      ? CLAUDE_RESERVE
      : 0;
  let score: number | undefined;
  let blocked = false;
  let resets: Date | undefined;
  const windows = usage.flatMap(({ provider, windows }) =>
    usageFamily(provider) === family ? windows : [],
  );
  for (const { remainingPercent, resetAt } of currentWindows(windows, now)) {
    if (remainingPercent === 0 || remainingPercent < reserve) {
      blocked = true;
      if (resetAt && (!resets || resetAt > resets)) resets = resetAt;
    }
    if (!resetAt) continue;
    const days = (resetAt.getTime() - now.getTime()) / DAY_MS;
    const remainingPerDay = remainingPercent / days;
    score = Math.min(score ?? remainingPerDay, remainingPerDay);
  }
  return { score, blocked, resets };
}

function effortFor(
  { efforts }: WorkerModel,
  configured: string,
  retryEffort?: string | null,
) {
  if (retryEffort === undefined)
    return efforts.includes(configured) ? configured : null;
  if (efforts.length === 0) return null;
  const from = retryEffort ?? configured;
  const exact = efforts.indexOf(from);
  const levels = ["minimal", "low", "medium", "high", "xhigh", "max"];
  const next =
    exact >= 0
      ? efforts[exact + 1]
      : efforts.find((effort) => levels.indexOf(effort) > levels.indexOf(from));
  const raised = next ?? efforts.at(-1) ?? null;
  return raised && efforts.indexOf(configured) > efforts.indexOf(raised)
    ? configured
    : raised;
}

export type WaitingForModel = {
  readonly pool: Pool;
  readonly provider?: string;
  readonly resets?: Date;
};

type Selection =
  | { readonly choice: ModelChoice; readonly waiting?: never }
  | { readonly choice?: never; readonly waiting: WaitingForModel };

export function pickModel({
  pool,
  members,
  inputs,
  author,
  retry,
}: PickModel): Selection {
  const limited = blockedProviders(inputs.out);
  const available = new Map(inputs.available.map((model) => [model.id, model]));
  const previousProvider = retry && providerOf(retry.model);
  const candidates = members.flatMap(({ model, effort }, position) => {
    const candidate = profile(model);
    const offered = available.get(model);
    if (!candidate || !permits(candidate, pool)) return [];
    if (author !== undefined && !eligibleReader(pool, author, model)) return [];
    const { family } = candidate;
    const provider = providerOf(model);
    const usage = headroom(family, pool, inputs);
    const rateLimitedUntil = limited.get(provider);
    const resets =
      rateLimitedUntil && usage.resets && usage.resets > rateLimitedUntil
        ? usage.resets
        : (rateLimitedUntil ?? usage.resets);
    if (!resets && !offered && !usage.blocked) return [];
    return [
      {
        model,
        effort,
        position,
        family,
        provider,
        offered,
        resets,
        score: usage.score,
        blocked: usage.blocked || rateLimitedUntil !== undefined,
      },
    ];
  });
  const ready = candidates.filter(
    ({ offered, blocked }) => offered && !blocked,
  );
  const different = ready.filter(
    ({ provider }) => provider !== previousProvider,
  );
  const ranked = retry && different.length > 0 ? different : ready;
  const winner = ranked.toSorted(
    (a, b) => (b.score ?? -1) - (a.score ?? -1) || a.position - b.position,
  )[0];
  if (winner?.offered) {
    const { model, family, offered } = winner;
    return {
      choice: {
        ...{ pool, model, family },
        effort: effortFor(offered, winner.effort, retry?.effort),
        reason:
          retry && winner.provider !== previousProvider
            ? "retry"
            : winner.score !== undefined
              ? "headroom"
              : "order",
      },
    };
  }
  const next = candidates
    .filter(({ blocked, resets }) => blocked && resets)
    .toSorted(
      (a, b) => (a.resets?.getTime() ?? 0) - (b.resets?.getTime() ?? 0),
    )[0];
  return {
    waiting: {
      pool,
      ...(next?.resets && {
        provider: providerNames[next.family],
        resets: next.resets,
      }),
    },
  };
}
