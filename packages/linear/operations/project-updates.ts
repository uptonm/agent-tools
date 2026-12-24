import type { Plan } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import type { LinearContext } from "../connect";
import { collect, pageOf } from "../pages";
import { findProject } from "./find/project";
import { getProject } from "./get-project";
import { save } from "./save";

export const HEALTHS = ["onTrack", "atRisk", "offTrack"] as const;
type Health = (typeof HEALTHS)[number];

const UPDATES = `
  query ProjectUpdates($filter: ProjectUpdateFilter, $first: Int!, $after: String) {
    projectUpdates(filter: $filter, first: $first, after: $after) {
      nodes { id body health url createdAt user { name displayName } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const updatesSchema = z.object({
  projectUpdates: pageOf(
    z.object({
      id: z.string(),
      body: z.string(),
      health: z.string(),
      url: z.string(),
      createdAt: z.string(),
      user: z.object({ name: z.string(), displayName: z.string() }),
    }),
  ),
});

export async function listProjectUpdates(
  client: LinearClient,
  {
    project: ref,
    limit,
    pageToken,
  }: { project: string; limit: number; pageToken?: string },
) {
  const project = await findProject(client, ref);
  const filter = { project: { id: { eq: project.id } } };
  const { nodes, ...more } = await collect(
    limit,
    async (page) => {
      const variables = { filter, ...page };
      return (await client.query(UPDATES, variables, updatesSchema))
        .projectUpdates;
    },
    pageToken,
  );
  return {
    project: project.name,
    updates: nodes.map(({ user, ...update }) => ({
      ...update,
      author: user.displayName || user.name,
    })),
    ...more,
  };
}

const CREATE_UPDATE = `
  mutation CreateProjectUpdate($input: ProjectUpdateCreateInput!) {
    projectUpdateCreate(input: $input) {
      success
      projectUpdate { id url health }
    }
  }
`;

const createdSchema = z.object({
  projectUpdate: z.object({
    id: z.string(),
    url: z.string(),
    health: z.string(),
  }),
});

export async function planProjectReport(
  { client }: LinearContext,
  input: { project: string; body: string; health: Health },
): Promise<Plan> {
  const { body, health } = input;
  const { project } = await getProject(client, input.project);
  return {
    description: `Would post it on the project "${project.name}", for everyone who follows that. Its health is ${project.health ?? "not set"} now, and ${health} then.`,
    async apply() {
      const { projectUpdate } = await save(client, {
        document: CREATE_UPDATE,
        field: "projectUpdateCreate",
        variables: { input: { projectId: project.id, body, health } },
        result: createdSchema,
        toDo: "post the update",
      });
      return { project: project.name, update: projectUpdate };
    },
  };
}
