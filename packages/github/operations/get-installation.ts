import { z } from "zod";
import type { GithubClient } from "../client";
import { missingPermissions } from "../permissions";

const REPOS_PER_PAGE = 30;

const reposSchema = z.object({
  total_count: z.int(),
  repositories: z.array(z.object({ full_name: z.string() })),
});

/** The App, and one page of the repos it can reach. No `installation` means it still has to be installed. */
export async function getInstallation(client: GithubClient, page = 1) {
  const { slug, installation } = await client.findInstallation();
  if (!installation) return { slug, installation: undefined };

  const { html_url: url, suspended_at, permissions } = installation;
  if (suspended_at) {
    return { slug, installation: { url, isSuspended: true as const } };
  }
  const { total_count, repositories } = await client.get({
    path: `/installation/repositories?per_page=${REPOS_PER_PAGE}&page=${page}`,
    what: "list of the App's repos",
    response: reposSchema,
  });
  return {
    slug,
    installation: {
      url,
      isSuspended: false as const,
      repos: repositories.map(({ full_name }) => full_name),
      repoCount: total_count,
      pageCount: Math.max(1, Math.ceil(total_count / REPOS_PER_PAGE)),
      missingPermissions: missingPermissions(permissions),
    },
  };
}
