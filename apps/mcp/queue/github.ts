import { connect, findSha, github } from "@agent-tools/github";
import { ToolError } from "@agent-tools/internal";
import { toolContext } from "../calls/tool-context";
import { latestTaskPull } from "../db/queue";
import { listReposOn } from "../db/repos-on";

// The only file of the queue that gets to the owner's GitHub.

const PULL_REQUEST =
  /^https:\/\/(github\.com\/([\w-]+)\/([\w.-]+))\/pull\/(\d{1,9})$/;

/** The repo of a pull request by its address, such as `github.com/acme/web`. */
export const repoOf = (url: string | null): string | undefined =>
  url?.match(PULL_REQUEST)?.[1]?.toLowerCase();

/** Whether this is the address of a pull request in this repo. */
export const isIn = (repo: string, url: string): boolean =>
  repoOf(url) === repo.toLowerCase();

/** A stopped or failed builder can leave a PR for the next one. */
export async function earlierPullOf(
  userId: string,
  issueId: string,
  repo?: string,
) {
  const earlier = await latestTaskPull(userId, issueId);
  const url = earlier?.pullRequest;
  return url &&
    !earlier.stops &&
    (repo === undefined || isIn(repo, url)) &&
    (earlier.state === "stopped" || earlier.state === "failed")
    ? url
    : undefined;
}

/** Whether two addresses lead to the same pull request: GitHub takes a name in any spelling, and a number with zeros before it. */
export function isSamePull(one: string | null, other: string): boolean {
  const numberOf = (url: string) => Number(url.match(PULL_REQUEST)?.[4]);
  const repo = repoOf(one);
  return (
    one !== null &&
    repo !== undefined &&
    repo === repoOf(other) &&
    numberOf(one) === numberOf(other)
  );
}

const REPO =
  /^(?:https:\/\/)?(?:github\.com\/)?([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/;

/** A repo as somebody typed it, as in `acme/web`. Undefined when it's none. */
export const repoPath = (typed: string): string | undefined =>
  typed.trim().match(REPO)?.[1];

/**
 * Which plans' repos the owner switched off, by an address such as
 * `github.com/acme/web`. The queue starts no work and reads no pull requests there, and
 * goes on where it was once one is on again. None are off while GitHub isn't
 * connected: a worker doesn't need that.
 */
export async function reposOff(
  userId: string,
): Promise<(repo: string) => boolean> {
  const repos = await listReposOn(userId);
  if (!repos) return () => false;
  const on = new Set(
    repos
      .filter(({ isGone }) => !isGone)
      .map(({ name }) => `github.com/${name}`.toLowerCase()),
  );
  return (repo) => !on.has(repo.toLowerCase());
}

/** Refuses a repo that's off, and says where its switch is. */
export async function refuseOff(userId: string, repo: string): Promise<void> {
  if (!(await reposOff(userId))(repo)) return;
  throw new ToolError(
    "not_allowed",
    `${repo.replace("github.com/", "")} isn't switched on for Agent Tools. The owner does that on the Connectors page, under GitHub.`,
  );
}

/** What a merge, a revert and running checks again need. */
const CHANGES = { contents: "write", pull_requests: "write", actions: "write" };

/**
 * GitHub for one pull request, for one step. It can only look. With
 * `changes`, it can do what a merge needs, in that repo and no other.
 */
export async function hubOf(userId: string, url: string, changes = false) {
  const [, , owner, name, number] = url.match(PULL_REQUEST) ?? [];
  if (!owner || !name) throw new Error("That's no pull request.");
  const context = toolContext(userId, github);
  const { client } = await connect(
    context,
    changes ? { permissions: CHANGES } : "look",
  );
  return { client, repo: { owner, name }, number: Number(number) };
}

export async function pushedHead(userId: string, repo: string, branch: string) {
  const [owner, name] = repoPath(repo)?.split("/") ?? [];
  if (!owner || !name)
    throw new ToolError("invalid_input", "The plan has no GitHub repository.");
  const { client } = await connect(toolContext(userId, github), "look");
  return findSha(client, { owner, name }, `refs/heads/${branch}`);
}
