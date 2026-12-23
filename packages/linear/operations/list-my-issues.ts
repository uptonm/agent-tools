import { z } from "zod";
import type { LinearClient } from "../client";

const LIST_MY_ISSUES = `
  query ListMyIssues($limit: Int!) {
    viewer {
      assignedIssues(
        first: $limit
        orderBy: updatedAt
        filter: { state: { type: { nin: ["completed", "canceled", "duplicate"] } } }
      ) {
        nodes { identifier title url priorityLabel dueDate updatedAt state { name } }
        pageInfo { hasNextPage }
      }
    }
  }
`;

const myIssuesSchema = z.object({
  viewer: z.object({
    assignedIssues: z.object({
      nodes: z.array(
        z.object({
          identifier: z.string(),
          title: z.string(),
          url: z.url(),
          priorityLabel: z.string(),
          dueDate: z.string().nullable(),
          updatedAt: z.string(),
          state: z.object({ name: z.string() }),
        }),
      ),
      pageInfo: z.object({ hasNextPage: z.boolean() }),
    }),
  }),
});

export async function listMyIssues(client: LinearClient, limit: number) {
  const { viewer } = await client.query(
    LIST_MY_ISSUES,
    { limit },
    myIssuesSchema,
  );
  const { nodes, pageInfo } = viewer.assignedIssues;
  return {
    issues: nodes.map(({ state, ...issue }) => ({
      ...issue,
      state: state.name,
    })),
    hasMore: pageInfo.hasNextPage,
  };
}
