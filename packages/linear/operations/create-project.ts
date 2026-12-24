import { z } from "zod";
import type { LinearClient } from "../client";
import { findPerson } from "./find/person";
import { findProjectStatus } from "./find/project-status";
import { findTeam } from "./find/team";
import { save } from "./save";

const CREATE_PROJECT = `
  mutation CreateProject($input: ProjectCreateInput!) {
    projectCreate(input: $input) {
      success
      project { id name url }
    }
  }
`;

const createdSchema = z.object({
  project: z.object({ id: z.string(), name: z.string(), url: z.url() }),
});

interface NewProject {
  name: string;
  team: string;
  description?: string;
  overview?: string;
  state?: string;
  lead?: string;
  startDate?: string;
  targetDate?: string;
}

export async function createProject(client: LinearClient, project: NewProject) {
  const { name, description, overview, startDate, targetDate } = project;
  const [team, status, lead] = await Promise.all([
    findTeam(client, project.team),
    project.state === undefined
      ? undefined
      : findProjectStatus(client, project.state),
    project.lead === undefined ? undefined : findPerson(client, project.lead),
  ]);
  const { project: created } = await save(client, {
    document: CREATE_PROJECT,
    field: "projectCreate",
    variables: {
      input: {
        name,
        teamIds: [team.id],
        description,
        content: overview,
        statusId: status?.id,
        leadId: lead?.id,
        startDate,
        targetDate,
      },
    },
    result: createdSchema,
    toDo: "create the project",
  });
  return { project: created, team: { key: team.key, name: team.name } };
}
