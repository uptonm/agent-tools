import { z } from "zod";
import type { GithubClient } from "../client";
import { repoSchema, toRepo } from "./get-repo";
import { takeItems } from "./pages";

/** GitHub can't sort or filter this list, so all of it is read first. */
const MAX_REPOS = 1000;

export async function listRepos(
  client: GithubClient,
  { name = "", limit }: { name?: string | undefined; limit: number },
) {
  const { items, hasMore } = await takeItems(MAX_REPOS, async (page) => {
    const { repositories } = await client.get({
      path: `/installation/repositories?${new URLSearchParams(page)}`,
      what: "list of the App's repos",
      response: z.object({
        repositories: z.array(repoSchema.extend({ id: z.int() })),
      }),
    });
    return repositories;
  });
  const found = items
    // The key is only for those that are on, but GitHub doesn't promise that its list is too.
    .filter(
      ({ id, full_name }) =>
        client.isOn(id) && full_name.toLowerCase().includes(name.toLowerCase()),
    )
    .toSorted((one, other) =>
      (other.pushed_at ?? "").localeCompare(one.pushed_at ?? ""),
    );
  return {
    repos: found.slice(0, limit).map(toRepo),
    hasMore: hasMore || found.length > limit,
  };
}
