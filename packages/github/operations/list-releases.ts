import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, pathOf, type Repo } from "../refs";

const releasesSchema = z.array(
  z.object({
    tag_name: z.string(),
    name: z.string().nullable(),
    published_at: z.string().nullable(),
    prerelease: z.boolean(),
    draft: z.boolean(),
    html_url: z.url(),
  }),
);

export async function listReleases(
  client: GithubClient,
  repo: Repo,
  limit: number,
) {
  const releases = await client.get({
    path: `${pathOf(repo)}/releases?per_page=${limit}`,
    what: `repo ${nameOf(repo)}`,
    response: releasesSchema,
  });
  return {
    releases: releases.map((release) => ({
      tag: release.tag_name,
      name: release.name,
      publishedAt: release.published_at,
      prerelease: release.prerelease,
      draft: release.draft,
      url: release.html_url,
    })),
  };
}
