import { expect, test } from "bun:test";
import { collect, collectAll } from "../packages/linear/pages";

test("Linear pagination follows an empty page when its cursor advances", async () => {
  const pages = [
    { nodes: [1], pageInfo: { hasNextPage: true, endCursor: "one" } },
    { nodes: [], pageInfo: { hasNextPage: true, endCursor: "two" } },
    { nodes: [2], pageInfo: { hasNextPage: false } },
  ];
  const cursors: Array<string | undefined> = [];
  const nodes = await collectAll(async ({ after }) => {
    cursors.push(after);
    const page = pages.shift();
    if (!page) throw new Error("Asked past the end");
    return page;
  });
  expect(nodes).toEqual([1, 2]);
  expect(cursors).toEqual([undefined, "one", "two"]);
});

test("Linear pagination marks missing and repeated continuation cursors incomplete", async () => {
  for (const endCursor of [undefined, "repeat"]) {
    const read = async () => ({
      nodes: [1],
      pageInfo: { hasNextPage: true, endCursor },
    });
    expect(await collect(50, read, "repeat")).toEqual({
      nodes: [1],
      hasMore: true,
      nextPageToken: undefined,
      interrupted: true,
    });
    await expect(collectAll(read, "repeat")).rejects.toThrow(
      "Linear did not finish the list",
    );
  }
});

test("Linear pagination can preserve a successful prefix and retry a failed page", async () => {
  const read = async ({ after }: { after?: string }) => {
    if (after) throw new Error("Service unavailable");
    return { nodes: [1], pageInfo: { hasNextPage: true, endCursor: "retry" } };
  };
  expect(await collect(250, read, undefined, true)).toEqual({
    nodes: [1],
    hasMore: true,
    nextPageToken: "retry",
    interrupted: true,
  });
  await expect(collectAll(read)).rejects.toThrow("Service unavailable");
});
