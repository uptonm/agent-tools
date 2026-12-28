import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import { collectAll, pageOf } from "../pages";
import { PLAN_ISSUE, planIssueSchema, readPlanIssue } from "./plan-issues";

const FIELDS = `
  ${PLAN_ISSUE}
  detailProject: project { id name }
  parent { id identifier title }
  createdAt
  children(first: 1) { nodes { id } }
`;

const detailSchema = planIssueSchema.extend({
  detailProject: z.object({ id: z.string(), name: z.string() }).nullable(),
  parent: z
    .object({ id: z.string(), identifier: z.string(), title: z.string() })
    .nullable(),
  createdAt: z.string(),
  children: z.object({ nodes: z.array(z.object({ id: z.string() })) }),
});

const DETAIL = `
  query TaskDetail($id: String!) {
    issue(id: $id) { ${FIELDS} }
  }
`;

const CHILDREN = `
  query TaskDetailChildren($id: String!, $first: Int!, $after: String) {
    issue(id: $id) {
      children(first: $first, after: $after) {
        nodes { ${FIELDS} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const detailResult = z.object({ issue: detailSchema.nullable() });
const childResult = z.object({
  issue: z.object({ children: pageOf(detailSchema) }),
});

export type DetailIssue = Awaited<ReturnType<typeof detailOf>>;

async function detailOf(
  client: LinearClient,
  row: z.output<typeof detailSchema>,
) {
  return {
    ...(await readPlanIssue(client, row)),
    project: row.detailProject,
    parent: row.parent,
    createdAt: row.createdAt,
    hasChildren: row.children.nodes.length > 0,
  };
}

export async function taskDetail(
  client: LinearClient,
  id: string,
  includeDescendants: boolean,
) {
  const warnings = client.warnings.length;
  const { issue } = await client.query(DETAIL, { id }, detailResult);
  if (!issue) return undefined;
  const task = await detailOf(client, issue);
  const descendants: DetailIssue[] = [];
  const seen = new Set([task.id]);
  const visit = async (parent: DetailIssue) => {
    if (!parent.hasChildren) return;
    const children = await collectAll(async (page) => {
      const { issue } = await client.query(
        CHILDREN,
        { id: parent.id, ...page, first: Math.min(page.first, 25) },
        childResult,
      );
      return issue.children;
    });
    for (const row of children) {
      if (seen.has(row.id)) {
        throw new ToolError(
          "upstream",
          "Linear returned a cycle in this epic.",
        );
      }
      seen.add(row.id);
      const child = await detailOf(client, row);
      descendants.push(child);
      await visit(child);
    }
  };
  if (includeDescendants) await visit(task);
  if (client.warnings.length !== warnings) {
    throw new ToolError(
      "upstream",
      "Linear returned an incomplete task. Try again.",
    );
  }
  return { task, descendants };
}
