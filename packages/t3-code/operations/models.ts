import { z } from "zod";
import type { T3CodeClient } from "../client";
import { type Level, levelSchema, levelsUpTo } from "../levels";
import { nameSchema } from "../shown";

const valueSchema = z.union([z.string(), z.boolean()]);

const capabilitiesSchema = z.object({
  runtimeMode: levelSchema,
  providers: z.array(
    z.object({
      providerInstanceId: z.string(),
      driverKind: z.string(),
      displayName: nameSchema.nullable(),
      models: z.array(
        z.object({
          id: z.string(),
          // Left out when it would only say the ID again.
          label: nameSchema.optional(),
          options: z
            .array(
              z.object({
                id: z.string(),
                values: z.array(valueSchema),
                default: valueSchema.optional(),
              }),
            )
            .default([]),
          favorite: z.boolean().default(false),
        }),
      ),
      omittedModels: z.number().default(0),
      /** Only sent when it can't do all of them. A newer T3 Code may have one more. */
      runtimeModes: z.array(z.string()).default([]),
      /** Why it can't be used right now, in sentences. */
      constraints: z.array(z.string()),
    }),
  ),
});

export interface Model {
  readonly id: string;
  readonly name: string;
  readonly isFavorite: boolean;
  /** Such as how hard it thinks. */
  readonly options: readonly {
    readonly id: string;
    readonly values: readonly (string | boolean)[];
    readonly usual?: string | boolean | undefined;
  }[];
}

export interface Provider {
  /** What a start names. There can be two of one kind, such as for two accounts. */
  readonly id: string;
  /** Such as `claudeAgent` or `codex`. */
  readonly kind: string;
  readonly name: string;
  /** Whether a thread can start with it now. */
  readonly isReady: boolean;
  /** What a thread can start with here: all that it can do, up to `highestLevel`. */
  readonly levels: readonly Level[];
  readonly models: readonly Model[];
  /** How many more it has, which only a search finds. */
  readonly moreModels: number;
}

export interface Choices {
  /** The most that this sign-in can give a thread. A sign-in that may only read says the same as Supervised. */
  readonly highestLevel: Level;
  readonly providers: readonly Provider[];
}

/** Which models there are to start a thread with. With `search`, those whose ID or name has it. */
export async function readChoices(
  client: T3CodeClient,
  search?: string,
): Promise<Choices> {
  const { runtimeMode, providers } = await client.look(
    "orchestrator_capabilities",
    search ? { search } : {},
    capabilitiesSchema,
  );
  return {
    highestLevel: runtimeMode,
    providers: providers.map((provider) => ({
      id: provider.providerInstanceId,
      kind: provider.driverKind,
      name: provider.displayName ?? provider.driverKind,
      isReady: provider.constraints.length === 0,
      levels: levelsUpTo(runtimeMode).filter(
        (level) =>
          provider.runtimeModes.length === 0 ||
          provider.runtimeModes.includes(level),
      ),
      models: provider.models.map(({ id, label, options, favorite }) => ({
        id,
        name: label ?? id,
        isFavorite: favorite,
        options: options.map(({ id, values, default: usual }) => ({
          ...{ id, values, usual },
        })),
      })),
      moreModels: provider.omittedModels,
    })),
  };
}
