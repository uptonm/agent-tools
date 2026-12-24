import { z } from "zod";
import type { LinearClient } from "../../client";
import { isSame, pickOne } from "./pick-one";

const PROJECT_STATUSES = `
  query ProjectStatuses {
    projectStatuses(first: 100) { nodes { id name type } }
  }
`;

const statusesSchema = z.object({
  projectStatuses: z.object({
    nodes: z.array(
      z.object({ id: z.string(), name: z.string(), type: z.string() }),
    ),
  }),
});

export async function readProjectStatuses(client: LinearClient) {
  const { projectStatuses } = await client.query(
    PROJECT_STATUSES,
    {},
    statusesSchema,
  );
  return projectStatuses.nodes;
}

/** By id or name first. A type such as "started" works when only one status has it. */
export async function findProjectStatus(
  client: LinearClient,
  name: string,
): Promise<{ id: string; name: string }> {
  const statuses = await readProjectStatuses(client);
  const exact = statuses.filter(
    (status) => isSame(status.id, name) || isSame(status.name, name),
  );
  return pickOne(
    "project status",
    name,
    exact.length > 0
      ? exact
      : statuses.filter((status) => isSame(status.type, name)),
    (status) => `${status.name} (${status.type})`,
    statuses.map((status) => status.name),
  );
}
