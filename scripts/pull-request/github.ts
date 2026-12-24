import { $ } from "bun";
import { REPO } from "./repo";

/** The pull request on GitHub, through `gh` and its sign-in. */

export interface PullRequest {
  number: number;
  url: string;
  title: string;
  body: string;
  /** The commit on main that it became. Undefined while it's open. */
  mergedAs?: string;
}

/**
 * The open one of a branch. Or the one that this commit was merged with,
 * because its text can still get what wasn't ready then.
 */
export async function findPullRequest(
  branch: string,
  commit: string,
): Promise<PullRequest | undefined> {
  const found: (Omit<PullRequest, "mergedAs"> & {
    state: "OPEN" | "MERGED" | "CLOSED";
    headRefOid: string;
    mergeCommit: { oid: string } | null;
  })[] =
    await $`gh pr list --state all --head ${branch} --json number,url,title,body,state,headRefOid,mergeCommit`
      .cwd(REPO)
      .json();
  const request =
    found.find(({ state }) => state === "OPEN") ??
    found.find(
      ({ state, headRefOid }) => state === "MERGED" && headRefOid === commit,
    );
  if (!request) return undefined;
  const { number, url, title, body, mergeCommit } = request;
  return { number, url, title, body, mergedAs: mergeCommit?.oid };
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
