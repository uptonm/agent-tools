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

/** Is that commit still to be pushed? Throws when this command mustn't do it. */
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
  return true;
}

/** Only this commit, whatever is checked out by now. Never over what somebody else pushed. */
export async function pushBranch(push: Push): Promise<void> {
  if (!(await needsPush(push))) return;
  const { commit, branch } = push;
  await git("push", "--quiet", "origin", `${commit}:refs/heads/${branch}`);
}
