import { $ } from "bun";
import { REPO } from "./repo";

/** The pull request on GitHub, through `gh` and its sign-in. */

export interface PullRequest {
  number: number;
  url: string;
  title: string;
  body: string;
}

/** The open one of a branch. */
export async function findPullRequest(
  branch: string,
): Promise<PullRequest | undefined> {
  const found: PullRequest[] =
    await $`gh pr list --state open --head ${branch} --json number,url,title,body`
      .cwd(REPO)
      .json();
  return found[0];
}

async function send(method: "POST" | "PATCH", path: string, values: object) {
  const input = Buffer.from(JSON.stringify(values));
  const answer =
    await $`gh api --method ${method} repos/{owner}/{repo}/${path} --input - < ${input}`
      .cwd(REPO)
      .json();
  return { number: answer.number, url: answer.html_url };
}

interface Text {
  title: string;
  body: string;
}

export const openPullRequest = (branch: string, base: string, text: Text) =>
  send("POST", "pulls", { head: branch, base, ...text });

export const changePullRequest = (number: number, text: Text) =>
  send("PATCH", `pulls/${number}`, text);

export const pushBranch = async (branch: string) => {
  await $`git push --quiet origin HEAD:refs/heads/${branch}`.cwd(REPO);
};
