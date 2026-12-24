import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, pathOf, type Repo } from "../refs";
import { runSchema, toRun } from "./list-runs";

const MAX_JOBS = 100;

const detailSchema = runSchema.extend({
  run_attempt: z.int().default(1),
  run_started_at: z.string().nullish(),
  head_sha: z.string(),
});

const jobsSchema = z.object({
  total_count: z.int(),
  jobs: z.array(
    z.object({
      id: z.int(),
      name: z.string(),
      status: z.string(),
      conclusion: z.string().nullable(),
      started_at: z.string().nullable(),
      completed_at: z.string().nullable(),
      html_url: z.string().nullable(),
      steps: z
        .array(z.object({ name: z.string(), conclusion: z.string().nullish() }))
        .default([]),
    }),
  ),
});

type Job = z.output<typeof jobsSchema>["jobs"][number];

/** For a job or one of its steps. */
export const hasFailed = ({
  conclusion,
}: {
  conclusion?: string | null | undefined;
}) => conclusion === "failure" || conclusion === "timed_out";

export const failedSteps = ({ steps }: Job) =>
  steps.filter(hasFailed).map(({ name }) => name);

const whatRun = (repo: Repo, id: number) =>
  `workflow run ${id} in ${nameOf(repo)}`;

/** Those of the newest attempt. */
export const listJobs = (client: GithubClient, repo: Repo, id: number) =>
  client.get({
    path: `${pathOf(repo)}/actions/runs/${id}/jobs?per_page=${MAX_JOBS}`,
    what: whatRun(repo, id),
    response: jobsSchema,
  });

function secondsBetween(start?: string | null, end?: string | null) {
  if (!start || !end) return null;
  return Math.round((Date.parse(end) - Date.parse(start)) / 1000);
}

export async function getRun(client: GithubClient, repo: Repo, id: number) {
  const [run, { jobs, total_count }] = await Promise.all([
    client.get({
      path: `${pathOf(repo)}/actions/runs/${id}`,
      what: whatRun(repo, id),
      response: detailSchema,
    }),
    listJobs(client, repo, id),
  ]);
  const startedAt = run.run_started_at ?? null;
  return {
    ...toRun(run),
    attempt: run.run_attempt,
    startedAt,
    headSha: run.head_sha,
    // Up to now, if the run hasn't finished.
    durationSeconds: secondsBetween(startedAt, run.updated_at),
    jobs: jobs.map((job) => ({
      id: job.id,
      name: job.name,
      status: job.status,
      conclusion: job.conclusion,
      failedSteps: failedSteps(job),
      startedAt: job.started_at,
      completedAt: job.completed_at,
      durationSeconds: secondsBetween(job.started_at, job.completed_at),
      url: job.html_url,
    })),
    jobsTruncated: total_count > jobs.length,
  };
}
