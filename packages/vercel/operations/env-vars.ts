import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { VercelClient } from "../client";
import { paginationSchema } from "./pages";
import { timestampSchema } from "./timestamp";

/** Vercel's own three. A team can add others, which only have an ID here. */
export const ENVIRONMENTS = ["production", "preview", "development"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

const variableSchema = z
  .object({
    id: z.string().nullish().default(null),
    key: z.string(),
    target: z.union([z.array(z.string()), z.string()]).nullish(),
    customEnvironmentIds: z.array(z.string()).default([]),
    gitBranch: z.string().nullish().default(null),
    type: z.string(),
    /** Set when an integration made it, such as a database's. */
    configurationId: z.string().nullish(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  // Vercel sends the value along, and it's dropped here: no tool ever sees it.
  .transform(({ key, target, configurationId, ...rest }) => ({
    ...rest,
    name: key,
    environments: [target ?? []].flat(),
    isFromIntegration: Boolean(configurationId),
  }));
export type Variable = z.output<typeof variableSchema>;

/** Vercel's docs show all three forms. */
const answerSchema = z.union([
  z.array(variableSchema).transform((envs) => ({
    ...{ envs, pagination: undefined },
    hiddenProductionEnvCount: 0,
  })),
  z.object({
    envs: z.array(variableSchema),
    pagination: paginationSchema.optional(),
    hiddenProductionEnvCount: z.int().default(0),
  }),
]);

/** Which environment variables a project has. Never what's in them. */
export async function listEnvVars(client: VercelClient, project: string) {
  const path = `/v10/projects/${pathPart(project)}/env`;
  const answer = await client.get(path, {}, answerSchema);
  return {
    variables: answer.envs,
    /** In production, and not shown to Agent Tools. */
    hiddenCount: answer.hiddenProductionEnvCount,
    hasMore: answer.pagination?.next != null,
  };
}
