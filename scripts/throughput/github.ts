import { z } from "zod";
import type { Attempt, Pull } from "./report";

const instant = z.iso.datetime({ offset: true }).transform(Date.parse);
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const ref = z.object({
  ref: z.string(),
  sha,
  repo: z.object({ full_name: z.string() }).nullable(),
});
const prSchema = z.object({
  number: z.number().int().positive(),
  created_at: instant,
  updated_at: instant,
  closed_at: instant.nullable(),
  merged_at: instant.nullable(),
  merge_commit_sha: sha.nullable(),
  head: ref,
  base: ref,
  mergeable_state: z.string().optional(),
});
const runSchema = z.object({
  id: z.number().int().positive(),
  run_attempt: z.number().int().positive(),
  head_sha: sha,
  head_branch: z.string().nullable(),
  event: z.string(),
  path: z.string().optional(),
  created_at: instant,
  run_started_at: instant.nullable(),
  updated_at: instant,
  conclusion: z.string().nullable(),
  pull_requests: z.array(z.object({ number: z.number() })),
  head_repository: z.object({ full_name: z.string() }).nullable(),
});
const jobSchema = z.object({
  name: z.string(),
  conclusion: z.string().nullable(),
  completed_at: instant.nullable(),
  steps: z
    .array(z.object({ name: z.string(), conclusion: z.string().nullable() }))
    .optional(),
});
const eventSchema = z.object({
  type: z.string(),
  created_at: instant,
  payload: z.object({ ref: z.string().optional(), before: sha.optional() }),
});
const commitSchema = z.object({
  parents: z.array(z.object({ sha })),
  commit: z.object({ committer: z.object({ date: instant }).nullable() }),
});

export type Get = (path: string) => Promise<unknown>;

async function pages<T>(
  get: Get,
  path: string,
  schema: z.ZodType<T[]>,
  stop = (_items: T[]) => false,
) {
  const result: T[] = [];
  for (let page = 1; ; page++) {
    const join = path.includes("?") ? "&" : "?";
    const rows = schema.parse(
      await get(`${path}${join}per_page=100&page=${page}`),
    );
    result.push(...rows);
    if (rows.length < 100 || stop(rows)) return result;
  }
}

function failures(jobs: z.output<typeof jobSchema>[]) {
  return jobs.flatMap(({ name, conclusion, steps }) => {
    if (
      !conclusion ||
      ["success", "skipped", "neutral", "cancelled"].includes(conclusion)
    )
      return [];
    const failed = steps?.filter((step) => step.conclusion === "failure") ?? [];
    return failed.length
      ? failed.map((step) => `${name} / ${step.name}`)
      : [`${name} / ${conclusion}`];
  });
}

export async function githubEvidence(
  get: Get,
  repo: string,
  base: string,
  since: number,
  until: number,
  mainHistory: ReadonlySet<string>,
  relevant: (pr: { number: number; branch: string }) => boolean,
  conflictCause: (base: string, head: string) => Promise<string> = async () =>
    "GitHub reports a merge conflict (paths unavailable)",
) {
  const host = `repos/${repo}`;
  // Include the preceding day for a deploy that crosses the window boundary.
  const start = since - 86_400_000;
  const lower = new Date(start).toISOString();
  const [repoEvents, prs] = await Promise.all([
    pages(get, `${host}/events`, z.array(eventSchema)),
    pages(
      get,
      `${host}/pulls?state=all&sort=updated&direction=desc&base=${encodeURIComponent(base)}`,
      z.array(prSchema),
      (items) => (items.at(-1)?.updated_at ?? Infinity) < start,
    ),
  ]);
  const baseRuns = `${host}/actions/workflows/ci.yml/runs`;
  async function workflows(filter: string, url = baseRuns) {
    const created = encodeURIComponent(`>=${lower}`);
    const perPage = (key: string) =>
      `${url}?${filter}&created=${created}&per_page=100&page=${key}`;
    const schema = z.object({
      total_count: z.number(),
      workflow_runs: z.array(runSchema),
    });
    const first = schema.parse(await get(perPage("1")));
    if (first.total_count >= 1000)
      throw new Error(
        "GitHub's workflow search reached its limit. Use a smaller time window.",
      );
    const rows = [...first.workflow_runs];
    for (let page = 2; page <= Math.ceil(first.total_count / 100); page++)
      rows.push(
        ...schema.parse(await get(perPage(String(page)))).workflow_runs,
      );
    return rows;
  }
  const [prRuns, mainRuns] = await Promise.all([
    workflows("event=pull_request"),
    workflows(`event=push&branch=${encodeURIComponent(base)}`),
  ]);
  // A successful deploy job is evidence even if CLI publication later fails.
  // Read by event so collection also works before the first train exists.
  const history = [...mainHistory];
  const trains = new Map<string, number>();
  for (const event of ["schedule", "workflow_dispatch"]) {
    const runs = await workflows(
      `event=${event}&branch=${encodeURIComponent(base)}`,
      `${host}/actions/runs`,
    );
    for (const run of runs) {
      if (
        run.path !== ".github/workflows/train.yml" ||
        run.head_branch !== base
      )
        continue;
      const { jobs } = z
        .object({ jobs: z.array(jobSchema) })
        .parse(
          await get(
            `${host}/actions/runs/${run.id}/attempts/1/jobs?per_page=100`,
          ),
        );
      const time = jobs.find(
        (job) => job.name === "deploy" && job.conclusion === "success",
      )?.completed_at;
      if (!time) continue;
      const index = history.indexOf(run.head_sha);
      for (const sha of index < 0 ? [run.head_sha] : history.slice(index)) {
        trains.set(sha, Math.min(time, trains.get(sha) ?? Infinity));
      }
    }
  }
  const creations = new Map<string, number[]>();
  for (const event of repoEvents) {
    const { before, ref } = event.payload;
    if (event.type !== "PushEvent" || !ref || before !== "0".repeat(40))
      continue;
    const list = creations.get(ref) ?? [];
    list.push(event.created_at);
    creations.set(ref, list);
  }
  const rows = [];
  for (const summary of prs) {
    const branch = summary.head.ref;
    if (
      summary.head.repo?.full_name.toLowerCase() !== repo.toLowerCase() ||
      !relevant({ number: summary.number, branch }) ||
      (summary.updated_at < start && summary.merged_at !== null)
    )
      continue;
    const pr = prSchema.parse(await get(`${host}/pulls/${summary.number}`));
    const mergeSha =
      pr.merged_at !== null ? (pr.merge_commit_sha ?? undefined) : undefined;
    const ci: Attempt[] = [];
    const train = mergeSha && trains.get(mergeSha);
    const deploys: number[] = train ? [train] : [];
    const workflows = [
      ...prRuns.filter(
        (run) =>
          run.pull_requests.some(({ number }) => number === pr.number) ||
          (!run.pull_requests.length &&
            run.head_branch === branch &&
            run.head_repository?.full_name.toLowerCase() ===
              repo.toLowerCase() &&
            run.created_at >= pr.created_at &&
            (pr.closed_at === null || run.created_at <= pr.closed_at)),
      ),
      ...mainRuns.filter((run) => run.head_sha === mergeSha),
    ];
    for (const workflow of workflows) {
      for (let number = 1; number <= workflow.run_attempt; number++) {
        const root = `${host}/actions/runs/${workflow.id}/attempts/${number}`;
        const run =
          number === workflow.run_attempt
            ? workflow
            : runSchema.parse(await get(root));
        const jobs: z.output<typeof jobSchema>[] = [];
        for (let page = 1; ; page++) {
          const result = z
            .object({ jobs: z.array(jobSchema) })
            .parse(await get(`${root}/jobs?per_page=100&page=${page}`));
          jobs.push(...result.jobs);
          if (result.jobs.length < 100) break;
        }
        const completed = jobs.flatMap(
          ({ completed_at }) => completed_at ?? [],
        );
        const target = run.event === "push" ? "main" : "PR";
        ci.push({
          id: `${run.id}/${number}`,
          target,
          sha: run.head_sha,
          queued: run.created_at,
          retry: number > 1,
          started: run.run_started_at ?? undefined,
          ended: run.conclusion
            ? completed.length
              ? Math.max(...completed)
              : run.updated_at
            : undefined,
          outcome: run.conclusion,
          causes: failures(jobs),
        });
        if (target === "main")
          for (const job of jobs) {
            if (
              job.name === "deploy" &&
              job.conclusion === "success" &&
              job.completed_at !== null
            )
              deploys.push(job.completed_at);
          }
      }
    }
    const commits = mainHistory.size
      ? await pages(
          get,
          `${host}/pulls/${pr.number}/commits`,
          z.array(commitSchema),
        )
      : [];
    const updates = commits.flatMap(({ parents, commit }) =>
      parents.slice(1).some(({ sha }) => mainHistory.has(sha)) &&
      commit.committer
        ? [commit.committer.date]
        : [],
    );
    const pull: Pull = {
      number: pr.number,
      opened: pr.created_at,
      head: pr.head.sha,
      merged: pr.merged_at ?? undefined,
      mergeSha,
      conflicts:
        pr.mergeable_state === "dirty"
          ? [
              {
                at: until - 1,
                cause: await conflictCause(pr.base.sha, pr.head.sha),
              },
            ]
          : [],
      updates,
      ci,
      deployed: deploys.sort((a, b) => a - b)[0],
    };
    rows.push({ branch, pull });
  }
  return { rows, creations };
}
