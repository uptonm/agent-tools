import { z } from "zod";
import type { T3CodeClient } from "../client";
import { type Level, levelSchema, levelsUpTo } from "../levels";
import { nameSchema } from "../shown";

const capabilitiesSchema = z.object({
  runtimeMode: levelSchema,
  providers: z.array(
    z.object({
      providerInstanceId: z.string(),
      // Left out when it would only say the ID again.
      models: z.array(
        z.object({ id: z.string(), label: nameSchema.optional() }),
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
  readonly model: string;
  /** The most that both the sign-in and the provider allow. */
  readonly level: Level;
}

export interface Models {
  /** What the user picked on T3 Code's page. A sign-in that may only read says the same as Supervised. */
  readonly highestLevel: Level;
  readonly models: readonly Model[];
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
    ({ providerInstanceId: provider, models, runtimeModes, constraints }) => {
      const level = levelsUpTo(runtimeMode).findLast(
        (level) => runtimeModes.length === 0 || runtimeModes.includes(level),
      );
      if (!level || constraints.length > 0) return [];
      return models.map(({ id: model, label: name = model }) => ({
        ...{ id: `${provider}/${model}`, name },
        ...{ provider, model, level },
      }));
    },
  );
  return { highestLevel: runtimeMode, models };
}
