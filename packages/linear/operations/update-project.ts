import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import { findProjectId } from "./find/project";
import { findProjectStatusId } from "./find/project-status";

const UPDATE_PROJECT = `
  mutation UpdateProject($id: String!, $input: ProjectUpdateInput!) {
    projectUpdate(id: $id, input: $input) {
      success
      project { id name url }
    }
  }
`;

const updatedSchema = z.object({
  projectUpdate: z.object({
    success: z.boolean(),
    project: z
      .object({ id: z.string(), name: z.string(), url: z.url() })
      .nullable(),
  }),
});

interface ProjectChanges {
  name?: string;
  description?: string;
  state?: string;
  targetDate?: string;
}

/** Sends only what was given, so everything else stays as it is. */
export async function updateProject(
  client: LinearClient,
  project: string,
  changes: ProjectChanges,
) {
  const [id, statusId] = await Promise.all([
    findProjectId(client, project),
    changes.state && findProjectStatusId(client, changes.state),
  ]);
  const { name, description, targetDate } = changes;
  const input = { name, description, statusId, targetDate };
  const { projectUpdate } = await client.mutate(
    UPDATE_PROJECT,
    { id, input },
    updatedSchema,
  );
  if (!projectUpdate.success || !projectUpdate.project) {
    throw new ToolError("upstream", "Linear did not update the project.");
  }
  return { project: projectUpdate.project, changed: input };
}
