import { z } from "zod";

/** Linear allows 250, but refuses a query that adds up to too many fields. */
const PAGE_SIZE = 50;

/** For lists that should be complete, such as teams. */
export const EVERYTHING = 250;

export const pageOf = <Node extends z.ZodType>(node: Node) =>
  z.object({
    nodes: z.array(node),
    pageInfo: z.object({
      hasNextPage: z.boolean(),
      endCursor: z.string().nullish(),
    }),
  });

interface Page<Node> {
  nodes: Node[];
  pageInfo: { hasNextPage: boolean; endCursor?: string | null };
}

export interface Found<Node> {
  nodes: Node[];
  hasMore: boolean;
  /** Where to go on. Undefined at the end. */
  nextPageToken: string | undefined;
}

/** Follows Linear's pages until there are `limit` nodes or no more pages. `start` is the `nextPageToken` of an earlier answer. */
export async function collect<Node>(
  limit: number,
  fetchPage: (page: { first: number; after?: string }) => Promise<Page<Node>>,
  start?: string,
): Promise<Found<Node>> {
  const nodes: Node[] = [];
  let after = start;
  while (true) {
    const first = Math.min(PAGE_SIZE, limit - nodes.length);
    const page = await fetchPage({ first, after });
    nodes.push(...page.nodes);
    const { hasNextPage, endCursor } = page.pageInfo;
    // An empty page with a cursor would otherwise go on forever.
    const isStuck = page.nodes.length === 0 || !endCursor;
    if (!hasNextPage || isStuck || nodes.length >= limit) {
      return {
        nodes: nodes.slice(0, limit),
        hasMore: hasNextPage,
        nextPageToken: (hasNextPage && endCursor) || undefined,
      };
    }
    after = endCursor;
  }
}
