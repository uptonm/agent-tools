import { describeChanges, type Plan, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearContext } from "../connect";
import { cycleName, findCycle } from "./find/cycle";
import { findLabels } from "./find/label";
import { findPerson } from "./find/person";
import { findProject } from "./find/project";
import { findState } from "./find/state";
import { describeIssue, readIssueNow } from "./issue-now";
import { PRIORITIES, type Priority, priorityNumber } from "./priority";
import { save } from "./save";

const UPDATE_ISSUE = `
  mutation UpdateIssue($id: String!, $input: IssueUpdateInput!) {
    issueUpdate(id: $id, input: $input) {
      success
      issue { id identifier url }
    }
  }
`;

const updatedSchema = z.object({
  issue: z.object({ id: z.string(), identifier: z.string(), url: z.url() }),
});

/** What an issue can be without. */
export const CLEARABLE = [
  "description",
  "assignee",
  "estimate",
  "project",
  "cycle",
  "parent",
  "dueDate",
] as const;

interface IssueChanges {
  issue: string;
  title?: string;
  description?: string;
  assignee?: string;
  priority?: Priority;
  state?: string;
  addLabels?: string[];
  removeLabels?: string[];
  estimate?: number;
  project?: string;
  cycle?: string;
  parent?: string;
  dueDate?: string;
  clear?: (typeof CLEARABLE)[number][];
}

/** Sends only what was given, so everything else stays as it is. */
export async function planIssueUpdate(
  { client }: LinearContext,
  { issue: ref, clear = [], ...changes }: IssueChanges,
): Promise<Plan> {
  const twice = clear.find((field) => changes[field] !== undefined);
  if (twice) {
    throw new ToolError(
      "invalid_input",
      `Send a new ${twice} or clear it, not both.`,
    );
  }
  const issue = await readIssueNow(client, ref);
  const { id: teamId } = issue.team;
  /** Null empties the field, and undefined leaves it alone. */
  const orClear = <Found>(
    field: (typeof CLEARABLE)[number],
    found: Found | undefined,
  ) => (clear.includes(field) ? null : found);

  const { state, assignee, project, cycle, parent } = changes;
  const { addLabels = [], removeLabels = [] } = changes;
  const [toState, toAssignee, toProject, toCycle, toParent, added, removed] =
    await Promise.all([
      state === undefined ? undefined : findState(client, teamId, state),
      assignee === undefined ? undefined : findPerson(client, assignee),
      project === undefined ? undefined : findProject(client, project),
      cycle === undefined ? undefined : findCycle(client, teamId, cycle),
      parent === undefined ? undefined : readIssueNow(client, parent),
      findLabels(client, teamId, addLabels),
      findLabels(client, teamId, removeLabels),
    ]);
  const labels = issue.labels.nodes;
  const removedIds = removed.map(({ id }) => id);
  const newLabels = [
    ...labels.filter(({ id }) => !removedIds.includes(id)),
    ...added.filter(({ id }) => !labels.some((label) => label.id === id)),
  ];
  const namesOf = (all: readonly { name: string }[]) =>
    all.map(({ name }) => name).join(", ");
  const linkOf = (link: { identifier: string; title: string }) =>
    `${link.identifier} ${link.title}`;

  // Linear leaves a description alone when it gets null, and empties it for "".
  const description = clear.includes("description") ? "" : changes.description;
  const estimate = orClear("estimate", changes.estimate);
  const dueDate = orClear("dueDate", changes.dueDate);
  const input = {
    title: changes.title,
    description,
    assigneeId: orClear("assignee", toAssignee?.id),
    priority: changes.priority && priorityNumber(changes.priority),
    stateId: toState?.id,
    addedLabelIds: added.length > 0 ? added.map(({ id }) => id) : undefined,
    removedLabelIds: removedIds.length > 0 ? removedIds : undefined,
    estimate,
    projectId: orClear("project", toProject?.id),
    cycleId: orClear("cycle", toCycle?.id),
    parentId: orClear("parent", toParent?.id),
    dueDate,
  };

  const { assignee: person } = issue;
  const differences = describeChanges([
    { name: "Title", before: issue.title, after: changes.title },
    { name: "State", before: issue.state.name, after: toState?.name },
    {
      name: "Priority",
      before: PRIORITIES[issue.priority] ?? String(issue.priority),
      after: changes.priority,
    },
    {
      name: "Assignee",
      before: person && (person.displayName || person.name),
      after: orClear("assignee", toAssignee?.name),
    },
    { name: "Labels", before: namesOf(labels), after: namesOf(newLabels) },
    { name: "Estimate", before: issue.estimate, after: estimate },
    {
      name: "Project",
      before: issue.project?.name ?? null,
      after: orClear("project", toProject?.name),
    },
    {
      name: "Cycle",
      before: issue.cycle && cycleName(issue.cycle),
      after: orClear("cycle", toCycle && cycleName(toCycle)),
    },
    {
      name: "Parent",
      before: issue.parent && linkOf(issue.parent),
      after: orClear("parent", toParent && linkOf(toParent)),
    },
    { name: "Due date", before: issue.dueDate, after: dueDate },
    { name: "Description", before: issue.description, after: description },
  ]);
  return {
    description: [
      describeIssue(issue),
      ...(differences.length > 0 ? differences : ["It's already like that."]),
    ].join("\n"),
    async apply() {
      const { issue: updated } = await save(client, {
        document: UPDATE_ISSUE,
        field: "issueUpdate",
        variables: { id: issue.id, input },
        result: updatedSchema,
        toDo: "update the issue",
      });
      return { issue: updated, changed: input };
    },
  };
}
