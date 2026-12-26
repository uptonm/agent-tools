import { ToolError } from "@agent-tools/internal";
import { z } from "zod";

/** Linear allows 250, but refuses a query that adds up to too many fields. */
const PAGE_SIZE = 50;

/** For lists that should be complete, such as teams. */
export const EVERYTHING = 250;

export const pageInfo = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullish(),
});

export const pageOf = <Node extends z.ZodType>(node: Node) =>
  z.object({ nodes: z.array(node), pageInfo });

interface Page<Node> {
  nodes: Node[];
  pageInfo: { hasNextPage: boolean; endCursor?: string | null };
}

export interface Found<Node> {
  nodes: Node[];
  hasMore: boolean;
  /** Where to go on. Undefined at the end. */
  nextPageToken: string | undefined;
  /** Linear said there was more without giving a usable way to get it. */
  interrupted?: true;
}

/** Follows Linear's pages until there are `limit` nodes or no more pages. `start` is the `nextPageToken` of an earlier answer. */
export async function collect<Node>(
  limit: number,
  fetchPage: (page: { first: number; after?: string }) => Promise<Page<Node>>,
  start?: string,
  keepOnError = false,
): Promise<Found<Node>> {
  const nodes: Node[] = [];
  let after = start;
  const seen = new Set<string>();
  if (start) seen.add(start);
  while (true) {
    const first = Math.min(PAGE_SIZE, limit - nodes.length);
    const page = await fetchPage({ first, after }).catch((error) => {
      if (!keepOnError) throw error;
      return undefined;
    });
    if (!page)
      return { nodes, hasMore: true, nextPageToken: after, interrupted: true };
    nodes.push(...page.nodes);
    const { hasNextPage, endCursor } = page.pageInfo;
    const interrupted = hasNextPage && (!endCursor || seen.has(endCursor));
    if (!hasNextPage || interrupted || nodes.length >= limit) {
      return {
        nodes: nodes.slice(0, limit),
        hasMore: hasNextPage,
        nextPageToken: (hasNextPage && !interrupted && endCursor) || undefined,
        ...(interrupted && { interrupted: true }),
      };
    }
    if (endCursor) seen.add(endCursor);
    after = endCursor ?? undefined;
  }
}

/** When a partial answer would be misleading, follow every page or refuse it. */
export async function collectAll<Node>(
  fetchPage: (page: { first: number; after?: string }) => Promise<Page<Node>>,
  start?: string,
): Promise<Node[]> {
  const { nodes, interrupted } = await collect(Infinity, fetchPage, start);
  if (interrupted)
    throw new ToolError(
      "upstream",
      "Linear did not finish the list. Try again.",
    );
  return nodes;
}

/** A connection's first page can be embedded in an issue. Follow any continuation. */
export async function finishPage<Node>(
  initial: Omit<Page<Node>, "pageInfo"> & { pageInfo?: Page<Node>["pageInfo"] },
  fetchPage: (page: { first: number; after?: string }) => Promise<Page<Node>>,
): Promise<Node[]> {
  const { nodes, pageInfo: page } = initial;
  if (!page?.hasNextPage) return nodes;
  if (!page.endCursor)
    throw new ToolError(
      "upstream",
      "Linear did not finish the list. Try again.",
    );
  return [...nodes, ...(await collectAll(fetchPage, page.endCursor))];
}
