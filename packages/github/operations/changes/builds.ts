import { type Plan, pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../../client";
import { nameOf, pathOf, type Repo } from "../../refs";
import { runSchema } from "../list-runs";
import { openRepo, refuse } from "./open-repo";

const LIVE = "It does whatever that workflow does, which can be a deploy.";

/** As the agent sent it, but always on one line, so that it can't pass for more of the preview. */
const quoteInput = (text: string) =>
  JSON.stringify(text).replace(
    /[\u007f-\u009f\u2028\u2029]/g,
    (sign) => `\\u${sign.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

const workflowSchema = z.object({
  id: z.int(),
  name: z.string(),
  path: z.string(),
  state: z.string(),
});

export async function planWorkflow(
  client: GithubClient,
  repo: Repo,
  file: string,
  asked: string | undefined,
  inputs: Record<string, string>,
): Promise<Plan> {
  const what = `workflow ${file} in ${nameOf(repo)}`;
  const path = `${pathOf(repo)}/actions/workflows/${pathPart(file)}`;
  const { label, defaultBranch } = await openRepo(client, repo);
  const workflow = await client.get({ path, what, response: workflowSchema });
  if (workflow.state !== "active") {
    throw refuse(`${what} is turned off on GitHub.`);
  }
  const ref = asked ?? defaultBranch;
  const given = Object.entries(inputs).map(
    ([key, value]) => `${quoteInput(key)}: ${quoteInput(value)}`,
  );
  return {
    description: [
      `This starts the workflow "${workflow.name}" (${workflow.path}) on ${ref} in ${label}, with ${given.length > 0 ? `these inputs: ${given.join(", ")}` : "no inputs"}.`,
      LIVE,
    ].join("\n"),
    async apply() {
      await client.change({
        method: "POST",
        path: `${path}/dispatches`,
        what,
        body: { ref, inputs },
      });
      return { started: workflow.name, ref };
    },
  };
}

const detailSchema = runSchema.extend({
  head_sha: z.string(),
  run_attempt: z.int().default(1),
});

async function openRun(client: GithubClient, repo: Repo, id: number) {
  const path = `${pathOf(repo)}/actions/runs/${id}`;
  const what = `workflow run ${id} in ${nameOf(repo)}`;
  const { label } = await openRepo(client, repo);
  const run = await client.get({ path, what, response: detailSchema });
  const { name, display_title, head_branch, head_sha } = run;
  return {
    ...{ run, path, what },
    label: `run ${id} of "${name ?? "a workflow"}" in ${label}: "${display_title}", on ${head_branch ?? "no branch"} at commit ${head_sha}`,
  };
}

export async function planRerun(
  client: GithubClient,
  repo: Repo,
  id: number,
  onlyFailed: boolean,
): Promise<Plan> {
  const { run, label, path, what } = await openRun(client, repo, id);
  if (run.status !== "completed") throw refuse(`${what} hasn't finished yet.`);
  if (onlyFailed && run.conclusion === "success") {
    throw refuse(`Nothing failed in ${what}.`);
  }
  return {
    description: [
      `This starts ${onlyFailed ? "the failed jobs of" : "all jobs of"} ${label}. It ended with "${run.conclusion}".`,
      `It runs that same commit again, also if there are newer ones. ${LIVE}`,
    ].join("\n"),
    async apply() {
      await client.change({
        method: "POST",
        path: `${path}/${onlyFailed ? "rerun-failed-jobs" : "rerun"}`,
        what,
      });
      return { run: id, attempt: run.run_attempt + 1, url: run.html_url };
    },
  };
}

export async function planCancel(
  client: GithubClient,
  repo: Repo,
  id: number,
): Promise<Plan> {
  const { run, label, path, what } = await openRun(client, repo, id);
  if (run.status === "completed") throw refuse(`${what} has finished.`);
  return {
    description: `This stops ${label}. What it did so far stays as it is, also when that's half of a deploy.`,
    async apply() {
      await client.change({ method: "POST", path: `${path}/cancel`, what });
      return { cancelled: id, url: run.html_url };
    },
  };
}
