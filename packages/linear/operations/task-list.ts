import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, pageOf } from "../pages";
import { CLOSED } from "./actionable-order";

const LIST = `
  query TaskList($first: Int!, $after: String) {
    issues(first: $first, after: $after, orderBy: updatedAt) {
      nodes {
        id identifier title url priority archivedAt trashed
        project { id name }
        parent { id }
        state { type }
        labels { nodes { name parent { name } } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const project = z.object({ id: z.string(), name: z.string() });
const label = z.object({
  name: z.string(),
  parent: z.object({ name: z.string() }).nullable(),
});
const schema = z.object({
  issues: pageOf(
    z.object({
      id: z.string(),
      identifier: z.string(),
      title: z.string(),
      url: z.url(),
      priority: z.number(),
      archivedAt: z.string().nullable(),
      trashed: z.boolean().nullable(),
      project: project.nullable(),
      parent: z.object({ id: z.string() }).nullable(),
      state: z.object({ type: z.string() }),
      labels: z.object({ nodes: z.array(label) }),
    }),
  ),
});

/** The owner's list includes issues outside the queue and closed issues. */
export async function listTaskIssues(client: LinearClient) {
  const { nodes, hasMore } = await collect(
    1000,
    async (page) => (await client.query(LIST, page, schema)).issues,
  );
  const issues = nodes
    .filter(({ archivedAt, trashed }) => archivedAt === null && !trashed)
    .map(
      ({
        archivedAt: _archive,
        trashed: _trash,
        parent,
        state,
        labels,
        ...issue
      }) => ({
        ...issue,
        parentId: parent?.id,
        state: state.type,
        closed: CLOSED.includes(state.type),
        labels: labels.nodes,
      }),
    )
    .toSorted(
      (one, other) =>
        (one.priority || 5) - (other.priority || 5) ||
        one.identifier.localeCompare(other.identifier, "en", { numeric: true }),
    );
  return { issues, hasMore };
}

export type TaskListIssue = Awaited<
  ReturnType<typeof listTaskIssues>
>["issues"][number];
