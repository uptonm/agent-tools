import { z } from "zod";
import type { VercelClient } from "../client";
import { eachItem, pageSize, paginationSchema, takeItems } from "./pages";
import { projectSchema, summarizeProject } from "./project";

const pageSchema = z.object({
  projects: z.array(projectSchema),
  pagination: paginationSchema,
});

export function eachProject(client: VercelClient, limit: string) {
  return eachItem(async (from) => {
    const page = await client.get("/v10/projects", { limit, from }, pageSchema);
    return { items: page.projects, pagination: page.pagination };
  });
}

export async function listProjects(client: VercelClient, limit: number) {
  const projects = eachProject(client, pageSize(limit));
  const { items, hasMore } = await takeItems(projects, limit);
  return { projects: items.map(summarizeProject), hasMore };
}
