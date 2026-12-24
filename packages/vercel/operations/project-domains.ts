import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { VercelClient } from "../client";
import { eachItem, pageSize, paginationSchema, takeItems } from "./pages";
import { timestampSchema } from "./timestamp";

const projectDomainSchema = z.object({
  name: z.string(),
  apexName: z.string().nullish().default(null),
  projectId: z.string().nullish().default(null),
  verified: z.boolean(),
  redirect: z.string().nullish().default(null),
  gitBranch: z.string().nullish().default(null),
  updatedAt: timestampSchema,
});

const pageSchema = z.object({
  domains: z.array(projectDomainSchema),
  pagination: paginationSchema,
});

const pathOf = (project: string) => `/v9/projects/${pathPart(project)}/domains`;

export type ProjectDomain = z.output<typeof projectDomainSchema>;

export const eachProjectDomain = (
  client: VercelClient,
  project: string,
  limit: string,
) =>
  eachItem(async (until) => {
    const query = { limit, until };
    const page = await client.get(pathOf(project), query, pageSchema);
    return { items: page.domains, pagination: page.pagination };
  });

/** The domains attached to one project. */
export async function listProjectDomains(
  client: VercelClient,
  project: string,
  limit: number,
) {
  const all = eachProjectDomain(client, project, pageSize(limit));
  const { items, hasMore } = await takeItems(all, limit);
  return { domains: items, hasMore };
}

export function getProjectDomain(
  client: VercelClient,
  project: string,
  name: string,
) {
  const path = `${pathOf(project)}/${pathPart(name)}`;
  return client.get(path, {}, projectDomainSchema);
}
