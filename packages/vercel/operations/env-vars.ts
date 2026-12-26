import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { VercelContext } from "../connect";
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
    visibility: z.string().nullish(),
    comment: z.string().nullish(),
    /** The integration that made it, such as a database's. */
    configurationId: z.string().nullish().default(null),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  // Vercel sends the value along, and it's dropped here: no tool ever sees it.
  .transform(({ key, target, ...rest }) => ({
    ...rest,
    name: key,
    environments: [target ?? []].flat(),
  }));

/** Vercel makes these itself, or keeps them from before. */
const VERCELS_OWN = ["system", "secret"];

type Maker = "agent-tools" | "integration" | "person" | "vercel";

function whoMade(
  { type, configurationId }: z.output<typeof variableSchema>,
  onlyOwner: string | undefined,
): Maker {
  if (VERCELS_OWN.includes(type)) return "vercel";
  if (configurationId === null) return "person";
  return configurationId === onlyOwner ? "agent-tools" : "integration";
}

/** `onlyOwner` is what `findOnlyOwner` says. */
function addOwner(
  variable: z.output<typeof variableSchema>,
  onlyOwner: string | undefined,
) {
  const {
    configurationId: _,
    comment: _comment,
    visibility: _visibility,
    ...rest
  } = variable;
  const madeBy = whoMade(variable, onlyOwner);
  const isOpen = onlyOwner === undefined && madeBy !== "vercel";
  return { ...rest, madeBy, canChange: isOpen || madeBy === "agent-tools" };
}
export type Variable = ReturnType<typeof addOwner>;

export const ONLY_OWN =
  "Vercel lets Agent Tools change only the environment variables that it made itself.";

/** Vercel's docs show all three forms. */
export const envVarsSchema = z.union([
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
export async function listEnvVars(
  { client, findOnlyOwner }: VercelContext,
  project: string,
) {
  const path = `/v10/projects/${pathPart(project)}/env`;
  const [answer, onlyOwner] = await Promise.all([
    client.get(path, {}, envVarsSchema),
    findOnlyOwner(),
  ]);
  return {
    variables: answer.envs.map((each) => addOwner(each, onlyOwner)),
    /** In production, and not shown to Agent Tools. */
    hiddenCount: answer.hiddenProductionEnvCount,
    hasMore: answer.pagination?.next != null,
    ...(onlyOwner && {
      note: `${ONLY_OWN} It may leave out others here, so one that isn't listed can still be there.`,
    }),
  };
}
