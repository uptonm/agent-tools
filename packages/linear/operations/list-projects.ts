import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";

export const PROJECT_STATES = [
  "backlog",
  "planned",
  "started",
  "paused",
  "completed",
  "canceled",
] as const;
export type ProjectState = (typeof PROJECT_STATES)[number];

export const PROJECT_ROW = `
  id name url health progress startDate targetDate
  status { name type }
  lead { name displayName }
`;

export const projectRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.url(),
  health: z.string().nullable(),
  progress: z.number(),
  startDate: z.string().nullable(),
  targetDate: z.string().nullable(),
  status: z.object({ name: z.string(), type: z.string() }),
  lead: z.object({ name: z.string(), displayName: z.string() }).nullable(),
});

/** `state` is the status's type, one of PROJECT_STATES. `status` is its name. */
export function toProjectRow(project: z.output<typeof projectRowSchema>) {
  const { status, lead, ...row } = projectRowSchema.parse(project);
  return {
    ...row,
    state: status.type,
    status: status.name,
    lead: lead && (lead.displayName || lead.name),
  };
}

const PROJECTS = `
  query Projects($first: Int!, $after: String) {
    projects(first: $first, after: $after) {
      nodes { ${PROJECT_ROW} }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const projectsSchema = z.object({ projects: pageOf(projectRowSchema) });

export async function listProjects(client: LinearClient, state?: ProjectState) {
  const { nodes, hasMore } = await collect(
    EVERYTHING,
    async (page) =>
      (await client.query(PROJECTS, page, projectsSchema)).projects,
  );
  const projects = nodes.map(toProjectRow);
  return {
    projects: state
      ? projects.filter((project) => project.state === state)
      : projects,
    hasMore,
  };
}
