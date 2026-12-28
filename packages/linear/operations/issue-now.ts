import { z } from "zod";
import type { LinearClient } from "../client";

const ISSUE_NOW = `
  query IssueNow($id: String!) {
    issue(id: $id) {
      id identifier title url description priority estimate dueDate archivedAt trashed
      state { name }
      team { id key }
      assignee { name displayName }
      project { id name }
      cycle { number name }
      parent { identifier title }
      labels(first: 50) { nodes { id name } }
      children(first: 50) { nodes { identifier title } pageInfo { hasNextPage } }
    }
  }
`;

const linkSchema = z.object({ identifier: z.string(), title: z.string() });

const issueSchema = linkSchema.extend({
  id: z.string(),
  url: z.url(),
  description: z.string().nullable(),
  priority: z.number(),
  estimate: z.number().nullable(),
  dueDate: z.string().nullable(),
  archivedAt: z.string().nullable(),
  trashed: z.boolean().nullable(),
  state: z.object({ name: z.string() }),
  team: z.object({ id: z.string(), key: z.string() }),
  assignee: z.object({ name: z.string(), displayName: z.string() }).nullable(),
  project: z.object({ id: z.string(), name: z.string() }).nullable(),
  cycle: z
    .object({ number: z.number(), name: z.string().nullable() })
    .nullable(),
  parent: linkSchema.nullable(),
  labels: z.object({
    nodes: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
  children: z.object({
    nodes: z.array(linkSchema),
    pageInfo: z.object({ hasNextPage: z.boolean() }),
  }),
});
export type IssueNow = z.output<typeof issueSchema>;

/** An issue as it is before a change, archived ones too. */
export async function readIssueNow(
  client: LinearClient,
  id: string,
): Promise<IssueNow> {
  const schema = z.object({ issue: issueSchema });
  return (await client.query(ISSUE_NOW, { id }, schema)).issue;
}

export const describeIssue = ({
  identifier,
  title,
  state,
}: Pick<IssueNow, "identifier" | "title" | "state">): string =>
  `${identifier} "${title}" (${state.name})`;
