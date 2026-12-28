import { ALREADY, refuse, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearContext } from "../connect";
import { findLabels } from "./find/label";
import { findProject } from "./find/project";
import { findState } from "./find/state";
import { getProject } from "./get-project";
import { type IssueNow, readIssueNow } from "./issue-now";
import { CREATE_LINK, DELETE_LINK, readPair } from "./link-issues";
import { type Priority, priorityNumber } from "./priority";
import { save } from "./save";

type Edit =
  | { project: string; content: string }
  | { task: string; blocker: string; link: boolean }
  | {
      task: string;
      title?: string | undefined;
      body?: string | undefined;
      labels?: string | undefined;
      state?: string | undefined;
      priority?: Priority | undefined;
      project?: string | undefined;
    };
function exact(issue: IssueNow, ref: string) {
  if (
    issue.archivedAt ||
    issue.trashed ||
    ![issue.id, issue.identifier].includes(ref)
  )
    throw refuse("Use the exact number or ID of an active task.");
}
export async function prepareEdit({ client }: LinearContext, edit: Edit) {
  if ("content" in edit) {
    const { project } = await getProject(client, edit.project);
    if (project.overview === edit.content) throw refuse(ALREADY);
    return {
      id: project.id,
      withdraw: false,
      before: { content: project.overview },
      after: { content: edit.content },
      async apply() {
        await save(client, {
          document: `mutation UpdateProject($id:String!,$input:ProjectUpdateInput!){projectUpdate(id:$id,input:$input){success project{id}}}`,
          field: "projectUpdate",
          variables: { id: project.id, input: { content: edit.content } },
          result: z.object({ project: z.object({ id: z.string() }) }),
          toDo: "update the plan",
        });
      },
    };
  }
  if ("blocker" in edit) {
    const { issue, related, relations, inverseRelations, links } =
      await readPair(client, edit.blocker, edit.task);
    exact(issue, edit.blocker);
    exact(related, edit.task);
    if (relations.nodes.length >= 250 || inverseRelations.nodes.length >= 250)
      throw refuse("There are too many links to verify this pair.");
    const matches = relations.nodes.filter(
      (row) => row.type === "blocks" && row.relatedIssue.id === related.id,
    );
    const [match] = matches;
    if (edit.link && links.length)
      throw refuse("These tasks are already linked. Nothing was replaced.");
    if (!edit.link && matches.length !== 1)
      throw refuse("There must be exactly one blocker in this direction.");
    const pair = { blocker: issue.id, task: related.id };
    return {
      id: related.id,
      withdraw: false,
      before: { ...pair, blocks: !!match },
      after: { ...pair, blocks: edit.link },
      async apply() {
        if (match)
          await save(client, {
            document: DELETE_LINK,
            field: "issueRelationDelete",
            variables: { id: match.id },
            result: z.object({}),
            toDo: "remove the blocker",
          });
        else
          await save(client, {
            document: CREATE_LINK,
            field: "issueRelationCreate",
            variables: {
              input: {
                issueId: issue.id,
                relatedIssueId: related.id,
                type: "blocks",
              },
            },
            result: z.object({ issueRelation: z.object({ id: z.string() }) }),
            toDo: "link the blocker",
          });
      },
    };
  }
  const issue = await readIssueNow(client, edit.task);
  exact(issue, edit.task);
  const before: Record<string, unknown> = {},
    after: Record<string, unknown> = {},
    input: Record<string, unknown> = {};
  function change(
    key: string,
    old: unknown,
    next: unknown,
    field = key,
    value = next,
  ) {
    if (next === undefined || JSON.stringify(old) === JSON.stringify(next))
      return;
    before[key] = old;
    after[key] = next;
    input[field] = value;
  }
  change("title", issue.title, edit.title);
  change("body", issue.description ?? "", edit.body, "description");
  if (edit.priority)
    change("priority", issue.priority, priorityNumber(edit.priority));
  if (edit.project) {
    const project = await findProject(client, edit.project);
    change("project", issue.project?.id ?? null, project.id, "projectId");
  }
  if (edit.state) {
    const state = await findState(client, issue.team.id, edit.state);
    change("state", issue.state.name, state.name, "stateId", state.id);
  }
  if (edit.labels !== undefined) {
    const refs =
      edit.labels === ""
        ? []
        : edit.labels.split(",").map((name) => name.trim());
    const labels = await findLabels(client, issue.team.id, refs);
    const old = issue.labels.nodes;
    if (
      old.length >= 50 ||
      labels.length >= 50 ||
      new Set(labels.map((l) => l.id)).size !== labels.length ||
      labels.some((l) => l.team && l.team.id !== issue.team.id)
    )
      throw refuse("Use fewer than 50 distinct labels from this team.");
    if (
      old.some(
        (l) =>
          l.name === "Sensitive" && !labels.some((next) => next.id === l.id),
      )
    )
      throw new ToolError(
        "not_allowed",
        "Only the owner can remove Sensitive in Linear.",
      );
    const groups = labels.flatMap((l) => (l.parent ? [l.parent.name] : []));
    if (new Set(groups).size !== groups.length)
      throw refuse("Choose one label per group.");
    const keys = (items: typeof old) => items.map((l) => l.id).sort();
    // Deltas preserve a Sensitive label added in Linear after this read.
    if (JSON.stringify(keys(old)) !== JSON.stringify(keys(labels))) {
      before.labels = old;
      after.labels = labels.map(({ id, name }) => ({ id, name }));
      input.removedLabelIds = keys(old).filter(
        (id) => !keys(labels).includes(id),
      );
      input.addedLabelIds = keys(labels).filter(
        (id) => !keys(old).includes(id),
      );
    }
  }
  if (!Object.keys(input).length) throw refuse(ALREADY);
  const withdraw = ["title", "body", "labels", "project"].some(
    (k) => k in after,
  );
  return {
    id: issue.id,
    withdraw,
    before,
    after,
    async apply() {
      await save(client, {
        document: `mutation UpdateIssue($id:String!,$input:IssueUpdateInput!){issueUpdate(id:$id,input:$input){success issue{id}}}`,
        field: "issueUpdate",
        variables: { id: issue.id, input },
        result: z.object({ issue: z.object({ id: z.string() }) }),
        toDo: "edit the task",
      });
    },
  };
}
