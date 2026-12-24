import { stripVTControlCharacters } from "node:util";
import { ToolError } from "@agent-tools/internal";
import type { GithubClient } from "../client";
import { nameOf, pathOf, type Repo } from "../refs";
import { linesOf } from "../text";
import { failedSteps, hasFailed, listJobs } from "./get-run";

/** One broken change can fail a job for each version of everything. Their logs say the same. */
const MAX_LOGS = 3;
/** To look for the failed ones in. */
const MAX_JOBS = 1000;
/** For each job. */
const MAX_TEXT = 60_000;

const TIME = /^\d{4}-\d\d-\d\dT[\d:.]+Z ?/;
const ERROR = "##[error]";

/** The lines up to the last error, or up to the end. What comes after is only cleaning up. */
async function readLog(
  body: ReadableStream<Uint8Array> | null,
  maxLines: number,
) {
  let total = 0;
  const last: string[] = [];
  let upToError: { lines: string[]; at: number } | undefined;
  for await (const raw of linesOf(body)) {
    const line = stripVTControlCharacters(raw).replace(TIME, "").trimEnd();
    total++;
    last.push(line);
    if (last.length > maxLines) last.shift();
    if (line.startsWith(ERROR)) upToError = { lines: [...last], at: total };
  }
  const { lines, at } = upToError ?? { lines: last, at: total };
  const text = lines.join("\n");
  return {
    log: text.slice(-MAX_TEXT),
    /** Of all lines, the one that `log` ends with. */
    ...{ endsAtLine: at, totalLines: total },
    truncated: at > lines.length || text.length > MAX_TEXT,
  };
}

interface Options {
  job?: number | undefined;
  lines: number;
}

export async function getRunLog(
  client: GithubClient,
  repo: Repo,
  run: number,
  { job, lines }: Options,
) {
  const { items: jobs } = await listJobs(client, repo, run, MAX_JOBS);
  const chosen = jobs.filter((each) =>
    job === undefined ? hasFailed(each) : each.id === job,
  );
  if (chosen.length === 0) {
    const reason =
      job === undefined
        ? `No job has failed in workflow run ${run} in ${nameOf(repo)}. For another job's log, say which job.`
        : `Workflow run ${run} in ${nameOf(repo)} has no job ${job}.`;
    throw new ToolError(
      "not_found",
      `${reason} github_get_run shows its jobs with their ids.`,
    );
  }
  const shown = chosen.slice(0, MAX_LOGS);
  return {
    jobs: await Promise.all(
      shown.map(async (each) => {
        const { id, name, conclusion } = each;
        const body = await client.getLog(
          `${pathOf(repo)}/actions/jobs/${id}/logs`,
          `log of job ${id} in ${nameOf(repo)}`,
        );
        return {
          ...{ id, name, conclusion, failedSteps: failedSteps(each) },
          ...(await readLog(body, lines)),
        };
      }),
    ),
    otherFailedJobs: chosen
      .slice(MAX_LOGS)
      .map(({ id, name }) => ({ id, name })),
  };
}
