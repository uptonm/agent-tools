import { z } from "zod";
import type { LinearClient } from "../../client";
import { collect, EVERYTHING, pageOf } from "../../pages";
import { isUuid, pickOne } from "./pick-one";

const PROJECTS_NAMED = `
  query ProjectsNamed($filter: ProjectFilter, $first: Int!, $after: String) {
    projects(filter: $filter, first: $first, after: $after) {
      nodes { id name }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const projectsSchema = z.object({
  projects: pageOf(z.object({ id: z.string(), name: z.string() })),
});

/** The one project with this id or exact name. */
export async function findProject(
  client: LinearClient,
  name: string,
): Promise<{ id: string; name: string }> {
  const filter = isUuid(name)
    ? { id: { eq: name.toLowerCase() } }
    : { name: { eqIgnoreCase: name } };
  const { nodes } = await collect(EVERYTHING, async (page) => {
    const variables = { filter, ...page };
    return (await client.query(PROJECTS_NAMED, variables, projectsSchema))
      .projects;
  });
  return pickOne(
    "project",
    name,
    nodes,
    (project) => `${project.name} (${project.id})`,
  );
}
