import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, parseRepo, type Repo } from "../refs";
import { cut } from "../text";

const MAX_FRAGMENTS = 3;
const MAX_FRAGMENT = 300;

/** GitHub leaves private repos out of an App's search without saying so. */
const PUBLIC_ONLY =
  "Private repos aren't included, because no repo was named. Name a repo to search it, private or not. The owner's own repos that aren't switched on for Agent Tools are left out.";

/** What GitHub takes for one repo, with or without quotes around the name. */
const NAMED = /(?:^|[\s(])repo:"?([\w-]+\/[\w.-]+)/gi;

const matchesSchema = z.object({
  total_count: z.int(),
  incomplete_results: z.boolean(),
  items: z.array(
    z.object({
      path: z.string(),
      html_url: z.url(),
      repository: z.object({
        id: z.int(),
        full_name: z.string(),
        owner: z.object({ id: z.int() }),
      }),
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
  const named = [...query.matchAll(NAMED)].map(([, name = ""]) => name);
  const isOneRepo = repo || named.length > 0;
  // GitHub would search any public one.
  for (const each of [...(repo ? [repo] : []), ...named.map(parseRepo)]) {
    await client.refuseOff(each);
  }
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
  const mayShow = await Promise.all(
    found.items.map((item) => client.mayShow(item.repository)),
  );
  const items = found.items.filter((_, index) => mayShow[index]);
  return {
    ...(isOneRepo ? {} : { note: PUBLIC_ONLY }),
    matches: items.map((item) => ({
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
