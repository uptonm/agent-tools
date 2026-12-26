import { z } from "zod";
import type { T3CodeClient } from "../client";
import { type Level, levelSchema, levelsUpTo } from "../levels";
import { nameSchema } from "../shown";

/** How hard a model thinks, as T3 Code names that option: each provider calls it something else. */
const EFFORT = ["effort", "reasoningEffort", "reasoning_effort"];

/**
 * No worker runs on the user's own entry for a provider: that one brings the
 * connectors of their account there, such as Gmail. Next to it stands an entry
 * without them, such as `codex-workers` next to `codex`. T3 Code doesn't tell
 * what's switched off in it, so its name is all that can be checked here.
 */
const FOR_WORKERS = "-workers";

export const isWorkerProvider = (instanceId: string): boolean =>
  instanceId.endsWith(FOR_WORKERS);

/** What a model can be started with. One that's in a form we don't know is no reason to do without the model. */
const optionsSchema = z
  .array(z.object({ id: z.string(), values: z.array(z.unknown()).default([]) }))
  .catch([]);

const capabilitiesSchema = z.object({
  runtimeMode: levelSchema,
  providers: z.array(
    z.object({
      providerInstanceId: z.string(),
      driverKind: z.string().optional(),
      /** Such as "Claude". Null when nobody gave it one. */
      displayName: nameSchema.nullish(),
      // Left out when it would only say the ID again.
      models: z.array(
        z.object({
          id: z.string(),
          label: nameSchema.optional(),
          options: optionsSchema.default([]),
        }),
      ),
      /** Only sent when it can't do all of them. A newer T3 Code may have one more. */
      runtimeModes: z.array(z.string()).default([]),
      /** Why it can't be used right now, in sentences. */
      constraints: z.array(z.string()),
    }),
  ),
});

/** A model that a worker can start with now. */
export interface Model {
  /** The user's own entry for the provider, and its model. Two providers can have the same one. */
  readonly id: string;
  readonly name: string;
  /** The entry for workers. Every start goes there. */
  readonly provider: string;
  /** What T3 Code's own pages call the provider. */
  readonly providerName: string;
  readonly providerDriver?: string;
  readonly model: string;
  /** The most that both the sign-in and the provider allow. */
  readonly level: Level;
  /** How hard it can think, from the least to the most, and what T3 Code calls that option. Without a choice, there are none. */
  readonly effort: { readonly option: string; readonly values: string[] };
}

export interface Models {
  /** What the user picked on T3 Code's page. A sign-in that may only read says the same as Supervised. */
  readonly highestLevel: Level;
  readonly models: readonly Model[];
  /** The user's own entries that have one for workers next to them, also when nothing can use that right now. */
  readonly ready: readonly string[];
  /** Listed worker models whose providers are temporarily constrained. */
  readonly unavailable: readonly string[];
}

function effortOf(options: z.output<typeof optionsSchema>): Model["effort"] {
  const { id: option = "", values = [] } =
    options.find(({ id }) => EFFORT.includes(id)) ?? {};
  const words = values.filter((value) => typeof value === "string");
  return { option, values: words };
}

/**
 * T3 Code leaves out the less usual ones, but never one that's marked as a
 * favorite there. With `search`, it finds all of them.
 */
export async function readModels(
  client: T3CodeClient,
  search?: string,
): Promise<Models> {
  const { runtimeMode, providers } = await client.look(
    "orchestrator_capabilities",
    search ? { search } : {},
    capabilitiesSchema,
  );
  const forWorkers = providers.flatMap((entry) => {
    const { providerInstanceId: provider, displayName } = entry;
    if (!isWorkerProvider(provider)) return [];
    const own = provider.slice(0, -FOR_WORKERS.length);
    const itsOwn = providers.find((one) => one.providerInstanceId === own);
    return { ...entry, own, displayName: itsOwn?.displayName ?? displayName };
  });
  const models = forWorkers.flatMap(
    ({
      own,
      providerInstanceId: provider,
      driverKind,
      displayName,
      models,
      runtimeModes,
      constraints,
    }) => {
      const level = levelsUpTo(runtimeMode).findLast(
        (level) => runtimeModes.length === 0 || runtimeModes.includes(level),
      );
      if (!level || constraints.length > 0) return [];
      return models.map(({ id: model, label: name = model, options }) => ({
        ...{ id: `${own}/${model}`, name },
        ...{ provider, providerName: displayName || own, model, level },
        ...(driverKind && driverKind !== own && { providerDriver: driverKind }),
        effort: effortOf(options),
      }));
    },
  );
  const ready = forWorkers.map(({ own }) => own);
  const unavailable = forWorkers.flatMap(({ own, models, constraints }) =>
    constraints.length > 0 ? models.map(({ id }) => `${own}/${id}`) : [],
  );
  return { highestLevel: runtimeMode, models, ready, unavailable };
}
