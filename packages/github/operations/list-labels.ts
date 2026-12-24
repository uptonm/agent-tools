import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, pathOf, type Repo } from "../refs";
import { takeItems } from "./pages";

const labelSchema = z.object({
  name: z.string(),
  description: z.string().nullish().default(null),
});

export async function listLabels(
  client: GithubClient,
  repo: Repo,
  limit: number,
) {
  const { items, hasMore } = await takeItems(limit, (page) =>
    client.get({
      path: `${pathOf(repo)}/labels?${new URLSearchParams(page)}`,
      what: `repo ${nameOf(repo)}`,
      response: z.array(labelSchema),
    }),
  );
  return { labels: items, hasMore };
}
