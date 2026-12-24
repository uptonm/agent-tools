import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, type Repo } from "../refs";
import { cut } from "../text";

const MAX_FRAGMENTS = 3;
const MAX_FRAGMENT = 300;

const matchesSchema = z.object({
  total_count: z.int(),
  incomplete_results: z.boolean(),
  items: z.array(
    z.object({
      path: z.string(),
      html_url: z.url(),
      repository: z.object({ full_name: z.string() }),
      text_matches: z.array(z.object({ fragment: z.string() })).default([]),
    }),
  ),
});

interface Search {
  query: string;
  owner?: string;
  repo?: Repo;
  limit: number;
}

export async function searchCode(
  client: GithubClient,
  { query, owner, repo, limit }: Search,
) {
  const parts = [
    query,
    owner && `user:${owner}`,
    repo && `repo:${nameOf(repo)}`,
  ];
  const parameters = new URLSearchParams({
    q: parts.filter(Boolean).join(" "),
    per_page: String(limit),
  });
  const found = await client.get({
    path: `/search/code?${parameters}`,
    what: "code search",
    accept: "application/vnd.github.text-match+json",
    response: matchesSchema,
  });
  return {
    matches: found.items.map((item) => ({
      repo: item.repository.full_name,
      path: item.path,
      url: item.html_url,
      fragments: item.text_matches
        .slice(0, MAX_FRAGMENTS)
        .map(({ fragment }) => cut(fragment, MAX_FRAGMENT).text),
    })),
    hasMore: found.total_count > limit,
    /** GitHub ran out of time, so there may be matches it didn't find. */
    isIncomplete: found.incomplete_results,
  };
}
