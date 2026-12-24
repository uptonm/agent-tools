import { z } from "zod";
import type { LinearClient } from "../client";
import { findProject } from "./find/project";
import { PROJECT_ROW, projectRowSchema, toProjectRow } from "./list-projects";

const PROJECT = `
  query Project($id: String!) {
    project(id: $id) {
      ${PROJECT_ROW}
      description content
      teams(first: 50) { nodes { key name } }
      projectMilestones(first: 50) { nodes { id name description targetDate } }
    }
  }
`;

const projectSchema = z.object({
  project: projectRowSchema.extend({
    description: z.string(),
    content: z.string().nullable(),
    teams: z.object({
      nodes: z.array(z.object({ key: z.string(), name: z.string() })),
    }),
    projectMilestones: z.object({
      nodes: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          description: z.string().nullable(),
          targetDate: z.string().nullable(),
        }),
      ),
    }),
  }),
});

export async function getProject(client: LinearClient, name: string) {
  const { id } = await findProject(client, name);
  const { project } = await client.query(PROJECT, { id }, projectSchema);
  return {
    project: {
      ...toProjectRow(project),
      description: project.description,
      overview: project.content,
      teams: project.teams.nodes,
      milestones: project.projectMilestones.nodes,
    },
  };
}
