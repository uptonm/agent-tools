const MAX_PAGE_SIZE = 100;

/** Up to `limit` items of a list that GitHub gives in pages. It asks for one more, to learn whether there are more. */
export async function takeItems<Item>(
  limit: number,
  getPage: (query: { per_page: string; page: string }) => Promise<Item[]>,
): Promise<{ items: Item[]; hasMore: boolean }> {
  const size = Math.min(limit + 1, MAX_PAGE_SIZE);
  const items: Item[] = [];
  for (let page = 1; items.length <= limit; page++) {
    const found = await getPage({ per_page: `${size}`, page: `${page}` });
    items.push(...found);
    if (found.length < size) break;
  }
  return { items: items.slice(0, limit), hasMore: items.length > limit };
}
