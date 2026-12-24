import { ToolError } from "@agent-tools/internal";
import { z } from "zod";

/** Stops a cursor that never ends. */
const MAX_PAGES = 20;
export const MAX_PAGE_SIZE = 100;

/** Projects continue from a token, everything else from a timestamp. */
export const paginationSchema = z.object({
  next: z.union([z.string(), z.number()]).nullish(),
});

interface Page<Item> {
  items: Item[];
  pagination: z.output<typeof paginationSchema>;
}

/** Every item, fetching the next page only once it's needed. */
export async function* eachItem<Item>(
  fetchPage: (cursor: string | undefined) => Promise<Page<Item>>,
): AsyncGenerator<Item> {
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { items, pagination } = await fetchPage(cursor);
    yield* items;
    if (pagination.next == null) return;
    cursor = String(pagination.next);
  }
  throw new ToolError("upstream", `Vercel sent over ${MAX_PAGES} pages.`);
}

/** One more than asked for, to learn whether there are more. */
export const pageSize = (limit: number) =>
  String(Math.min(limit + 1, MAX_PAGE_SIZE));

export async function takeItems<Item>(
  items: AsyncGenerator<Item>,
  limit: number,
): Promise<{ items: Item[]; hasMore: boolean }> {
  const taken: Item[] = [];
  for await (const item of items) {
    if (taken.length === limit) return { items: taken, hasMore: true };
    taken.push(item);
  }
  return { items: taken, hasMore: false };
}
