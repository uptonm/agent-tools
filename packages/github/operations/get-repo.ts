import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, pathOf, type Repo } from "../refs";

export const repoSchema = z.object({
  name: z.string(),
  full_name: z.string(),
  description: z.string().nullable(),
  default_branch: z.string(),
  visibility: z.string(),
  archived: z.boolean(),
  fork: z.boolean(),
  html_url: z.url(),
  pushed_at: z.string().nullable(),
});

export const toRepo = (found: z.output<typeof repoSchema>) => ({
  name: found.name,
  nameWithOwner: found.full_name,
  description: found.description,
  defaultBranch: found.default_branch,
  visibility: found.visibility,
  isPrivate: found.visibility !== "public",
  isArchived: found.archived,
  isFork: found.fork,
  url: found.html_url,
  pushedAt: found.pushed_at,
});

export const getRepo = async (client: GithubClient, repo: Repo) =>
  toRepo(
    await client.get({
      path: pathOf(repo),
      what: `repo ${nameOf(repo)}`,
      response: repoSchema,
    }),
  );
