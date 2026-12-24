import { describeChanges, type Plan, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearContext } from "../connect";
import { findPerson } from "./find/person";
import { findProjectStatus } from "./find/project-status";
import { getProject } from "./get-project";
import { save } from "./save";

const UPDATE_PROJECT = `
  mutation UpdateProject($id: String!, $input: ProjectUpdateInput!) {
    projectUpdate(id: $id, input: $input) {
      success
      project { id name url }
    }
  }
`;

const updatedSchema = z.object({
  project: z.object({ id: z.string(), name: z.string(), url: z.url() }),
});

/** What a project can be without. */
export const CLEARABLE = [
  "description",
  "lead",
  "startDate",
  "targetDate",
] as const;

interface ProjectChanges {
  project: string;
  name?: string;
  description?: string;
  overview?: string;
  state?: string;
  lead?: string;
  startDate?: string;
  targetDate?: string;
  clear?: (typeof CLEARABLE)[number][];
}

/** Sends only what was given, so everything else stays as it is. */
export async function planProjectUpdate(
  { client }: LinearContext,
  { project: ref, clear = [], ...changes }: ProjectChanges,
): Promise<Plan> {
  const twice = clear.find((field) => changes[field] !== undefined);
  if (twice) {
    throw new ToolError(
      "invalid_input",
      `Send a new ${twice} or clear it, not both.`,
    );
  }
  const [{ project }, status, lead] = await Promise.all([
    getProject(client, ref),
    changes.state === undefined
      ? undefined
      : findProjectStatus(client, changes.state),
    changes.lead === undefined ? undefined : findPerson(client, changes.lead),
  ]);
  const orClear = <Found>(
    field: (typeof CLEARABLE)[number],
    found: Found | undefined,
  ) => (clear.includes(field) ? null : found);
  const { name, overview } = changes;
  const description = clear.includes("description") ? "" : changes.description;
  const startDate = orClear("startDate", changes.startDate);
  const targetDate = orClear("targetDate", changes.targetDate);
  const input = {
    name,
    description,
    content: overview,
    statusId: status?.id,
    leadId: orClear("lead", lead?.id),
    startDate,
    targetDate,
  };
  const differences = describeChanges([
    { name: "Name", before: project.name, after: name },
    { name: "State", before: project.status, after: status?.name },
    { name: "Lead", before: project.lead, after: orClear("lead", lead?.name) },
    { name: "Start date", before: project.startDate, after: startDate },
    { name: "Target date", before: project.targetDate, after: targetDate },
    { name: "Description", before: project.description, after: description },
    { name: "Overview", before: project.overview, after: overview },
  ]);
  return {
    description: [
      `The project "${project.name}" (${project.status})`,
      ...(differences.length > 0 ? differences : ["It's already like that."]),
    ].join("\n"),
    async apply() {
      const { project: updated } = await save(client, {
        document: UPDATE_PROJECT,
        field: "projectUpdate",
        variables: { id: project.id, input },
        result: updatedSchema,
        toDo: "update the project",
      });
      return { project: updated, changed: input };
    },
  };
}
