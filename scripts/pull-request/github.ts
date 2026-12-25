import { ask, git } from "./repo";

/** The pull request on GitHub, through `gh` and its sign-in. */

export interface PullRequest {
  number: number;
  url: string;
  title: string;
  body: string;
  /** The branch it goes into. */
  base: string;
  /** The commit there that it became. Undefined while it's open. */
  mergedAs?: string;
}

const FIELDS =
  "number,url,title,body,state,baseRefName,headRefOid,mergeCommit" as const;

/**
 * The open one of a branch. Or the one that this commit was merged with,
 * because its text can still get what wasn't ready then.
 */
export async function findPullRequest(
  branch: string,
  commit: string,
): Promise<PullRequest | undefined> {
  const found: (Pick<PullRequest, "number" | "url" | "title" | "body"> & {
    state: "OPEN" | "MERGED" | "CLOSED";
    baseRefName: string;
    headRefOid: string;
    mergeCommit: { oid: string } | null;
  })[] = JSON.parse(
    await ask([
      ...["gh", "pr", "list", "--state", "all"],
      ...["--head", branch, "--json", FIELDS],
    ]),
  );
  const request =
    found.find(({ state }) => state === "OPEN") ??
    found.find(
      ({ state, headRefOid }) => state === "MERGED" && headRefOid === commit,
    );
  if (!request) return undefined;
  const { number, url, title, body, baseRefName, mergeCommit } = request;
  return {
    ...{ number, url, title, body, base: baseRefName },
    mergedAs: mergeCommit?.oid,
  };
}

async function send(method: "POST" | "PATCH", path: string, values: object) {
  const answer = JSON.parse(
    await ask(
      [
        ...["gh", "api", "--method", method],
        ...[`repos/{owner}/{repo}/${path}`, "--input", "-"],
      ],
      JSON.stringify(values),
    ),
  );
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

/** Others build on these. GitHub can't protect them on our plan, so this is what does. */
const SHARED = ["main", "next"];

interface Push {
  commit: string;
  branch: string;
  base: string;
}

/** Is that commit still to be pushed? Throws when this command mustn't do it, or GitHub wouldn't take it. */
export async function needsPush({ commit, branch, base }: Push) {
  const place = `refs/heads/${branch}`;
  if (branch === base) {
    throw new Error(`Switch to a branch of your own. This is ${base} itself.`);
  }
  const there = await git("ls-remote", "origin", place);
  if (there.startsWith(commit)) return false;
  if (SHARED.includes(branch)) {
    throw new Error(
      `This command never pushes to ${branch}. Push ${commit.slice(0, 7)} there yourself first.`,
    );
  }
  if (there) {
    await git("fetch", "--quiet", "origin", place);
    const [onGitHub = ""] = there.split("\t");
    // Where both last had the same.
    const shared = await git("merge-base", onGitHub, commit).catch(() => "");
    if (shared !== onGitHub) {
      throw new Error(
        `${branch} has commits on GitHub that aren't in ${commit.slice(0, 7)}. Get them with git pull. If they're old ones of yours, push yours over them yourself.`,
      );
    }
  }
  return true;
}

/** Only this commit, whatever is checked out by now. Never over what somebody else pushed. */
export async function pushBranch(push: Push): Promise<void> {
  if (!(await needsPush(push))) return;
  const { commit, branch } = push;
  await git("push", "--quiet", "origin", `${commit}:refs/heads/${branch}`);
}

/** CI's step that reads the text. A test holds this to ci.yml. */
export const READS_THE_TEXT =
  "Check that the pull request shows what it changes";

/**
 * Starts CI again where it stopped at the text and nowhere else: somebody
 * pushed this commit before its text was there, and it's there now. Any other
 * failure is for a person to look at. True when it was started.
 */
export async function checkAgain(commit: string): Promise<boolean> {
  const actions = "repos/{owner}/{repo}/actions/runs";
  const read = async (path: string) =>
    JSON.parse(await ask(["gh", "api", `${actions}${path}`]));
  const { workflow_runs: runs } = await read(
    `?head_sha=${commit}&event=pull_request&status=failure`,
  );
  let isStarted = false;
  for (const { id } of runs) {
    const { jobs }: { jobs: Job[] } = await read(`/${id}/jobs`);
    const failed = jobs.flatMap(({ steps }) =>
      steps.filter(({ conclusion }) => conclusion === "failure"),
    );
    const isOnlyTheText =
      failed.length > 0 && failed.every(({ name }) => name === READS_THE_TEXT);
    if (!isOnlyTheText) continue;
    const again = `${actions}/${id}/rerun-failed-jobs`;
    await ask(["gh", "api", "--method", "POST", again]);
    isStarted = true;
  }
  return isStarted;
}

interface Job {
  steps: { name: string; conclusion: string | null }[];
}
