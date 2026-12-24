import { z } from "zod";
import type { LinearClient } from "../client";
import { ISSUE_ROW, issueRowSchema, toIssueRow } from "./issue-row";

const ISSUE = `
  query Issue($id: String!) {
    issue(id: $id) {
      ${ISSUE_ROW}
      description estimate createdAt
      team { key name }
      cycle { number name }
      parent { identifier title }
      labels(first: 50) { nodes { name } }
      relations(first: 50) { nodes { type relatedIssue { identifier title } } }
      inverseRelations(first: 50) { nodes { type issue { identifier title } } }
      comments(first: 50) { nodes { id } pageInfo { hasNextPage } }
    }
  }
`;

const linkSchema = z.object({ identifier: z.string(), title: z.string() });
const listOf = <Node extends z.ZodType>(node: Node) =>
  z.object({ nodes: z.array(node) });

const issueSchema = z.object({
  issue: issueRowSchema.extend({
    description: z.string().nullable(),
    estimate: z.number().nullable(),
    createdAt: z.string(),
    team: z.object({ key: z.string(), name: z.string() }),
    cycle: z
      .object({ number: z.number(), name: z.string().nullable() })
      .nullable(),
    parent: linkSchema.nullable(),
    labels: listOf(z.object({ name: z.string() })),
    relations: listOf(z.object({ type: z.string(), relatedIssue: linkSchema })),
    inverseRelations: listOf(z.object({ type: z.string(), issue: linkSchema })),
    comments: listOf(z.object({ id: z.string() })).extend({
      pageInfo: z.object({ hasNextPage: z.boolean() }),
    }),
  }),
});

export async function getIssue(client: LinearClient, id: string) {
  const { issue } = await client.query(ISSUE, { id }, issueSchema);
  return {
    issue: {
      ...toIssueRow(issue),
      description: issue.description,
      estimate: issue.estimate,
      createdAt: issue.createdAt,
      team: issue.team,
      cycle: issue.cycle,
      parent: issue.parent,
      labels: issue.labels.nodes.map(({ name }) => name),
      relations: issue.relations.nodes.map(({ type, relatedIssue }) => ({
        type,
        issue: relatedIssue,
      })),
      inverseRelations: issue.inverseRelations.nodes,
      commentCount: issue.comments.nodes.length,
      hasMoreComments: issue.comments.pageInfo.hasNextPage,
    },
  };
}
