import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, pathOf, type Repo } from "../refs";

/** GitHub takes a status or a conclusion here. */
export const RUN_STATUSES = [
  "queued",
  "in_progress",
  "completed",
  "requested",
  "waiting",
  "pending",
  "success",
  "failure",
  "cancelled",
  "skipped",
  "neutral",
  "stale",
  "timed_out",
  "action_required",
] as const;

export const runSchema = z.object({
  id: z.int(),
  run_number: z.int(),
  name: z.string().nullish(),
  display_title: z.string(),
  head_branch: z.string().nullable(),
  event: z.string(),
  status: z.string().nullable(),
  conclusion: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  html_url: z.url(),
});

export function toRun(run: z.output<typeof runSchema>) {
  return {
    id: run.id,
    number: run.run_number,
    workflow: run.name ?? null,
    title: run.display_title,
    branch: run.head_branch,
    event: run.event,
    status: run.status,
    conclusion: run.conclusion,
    createdAt: run.created_at,
    updatedAt: run.updated_at,
    url: run.html_url,
  };
}

interface Filters {
  branch?: string;
  status?: (typeof RUN_STATUSES)[number];
  limit: number;
}

export async function listRuns(
  client: GithubClient,
  repo: Repo,
  { branch, status, limit }: Filters,
) {
  const query = new URLSearchParams({ per_page: String(limit) });
  if (branch) query.set("branch", branch);
  if (status) query.set("status", status);
  const { total_count, workflow_runs } = await client.get({
    path: `${pathOf(repo)}/actions/runs?${query}`,
    what: `repo ${nameOf(repo)}`,
    response: z.object({
      total_count: z.int(),
      workflow_runs: z.array(runSchema),
    }),
  });
  return { runs: workflow_runs.map(toRun), hasMore: total_count > limit };
}
