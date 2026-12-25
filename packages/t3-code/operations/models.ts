import { z } from "zod";
import type { T3CodeClient } from "../client";
import { type Level, levelSchema, levelsUpTo } from "../levels";
import { nameSchema } from "../shown";

/** How hard a model thinks, as T3 Code names that option: each provider calls it something else. */
const EFFORT = ["effort", "reasoningEffort", "reasoning_effort"];

/** What a model can be started with. One that's in a form we don't know is no reason to do without the model. */
const optionsSchema = z
  .array(z.object({ id: z.string(), values: z.array(z.unknown()).default([]) }))
  .catch([]);

const capabilitiesSchema = z.object({
  runtimeMode: levelSchema,
  providers: z.array(
    z.object({
      providerInstanceId: z.string(),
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

/** A model that a thread can start with now. */
export interface Model {
  /** The provider and its model, because two providers can have the same one. */
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  /** What T3 Code's own pages call the provider. */
  readonly providerName: string;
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
  const models = providers.flatMap(
    ({
      providerInstanceId: provider,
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
        ...{ id: `${provider}/${model}`, name },
        ...{ provider, providerName: displayName || provider, model, level },
        effort: effortOf(options),
      }));
    },
  );
  return { highestLevel: runtimeMode, models };
}
