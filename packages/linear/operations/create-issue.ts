import { z } from "zod";
import type { LinearClient } from "../client";
import { findCycle } from "./find/cycle";
import { findLabels } from "./find/label";
import { findPerson } from "./find/person";
import { findProject } from "./find/project";
import { findState } from "./find/state";
import { findTeam } from "./find/team";
import { type Priority, priorityNumber } from "./priority";
import { save } from "./save";

const CREATE_ISSUE = `
  mutation CreateIssue($input: IssueCreateInput!) {
    issueCreate(input: $input) {
      success
      issue { id identifier title url }
    }
  }
`;

const createdSchema = z.object({
  issue: z.object({
    id: z.string(),
    identifier: z.string(),
    title: z.string(),
    url: z.url(),
  }),
});

interface NewIssue {
  /** Linear's ID for it, a UUID, when the caller has to know it beforehand. */
  id?: string;
  title: string;
  team: string;
  description?: string;
  project?: string;
  assignee?: string;
  priority?: Priority;
  state?: string;
  labels?: string[];
  estimate?: number;
  cycle?: string;
  parent?: string;
  dueDate?: string;
}

export async function createIssue(client: LinearClient, issue: NewIssue) {
  const team = await findTeam(client, issue.team);
  const [project, assignee, state, cycle, labels] = await Promise.all([
    issue.project === undefined
      ? undefined
      : findProject(client, issue.project),
    issue.assignee === undefined
      ? undefined
      : findPerson(client, issue.assignee),
    issue.state === undefined
      ? undefined
      : findState(client, team.id, issue.state),
    issue.cycle === undefined
      ? undefined
      : findCycle(client, team.id, issue.cycle),
    findLabels(client, team.id, issue.labels ?? []),
  ]);
  const { issue: created } = await save(client, {
    document: CREATE_ISSUE,
    field: "issueCreate",
    variables: {
      input: {
        id: issue.id,
        title: issue.title,
        teamId: team.id,
        description: issue.description,
        projectId: project?.id,
        assigneeId: assignee?.id,
        priority: issue.priority && priorityNumber(issue.priority),
        stateId: state?.id,
        labelIds: labels.length > 0 ? labels.map(({ id }) => id) : undefined,
        estimate: issue.estimate,
        cycleId: cycle?.id,
        // Linear takes an identifier such as ENG-123 here.
        parentId: issue.parent,
        dueDate: issue.dueDate,
      },
    },
    result: createdSchema,
    toDo: "create the issue",
  });
  return { issue: created, team: { key: team.key, name: team.name } };
}
