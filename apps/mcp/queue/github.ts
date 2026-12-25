import { connect, github } from "@agent-tools/github";
import { toolContext } from "../calls/tool-context";

// The only file of the queue that gets to the owner's GitHub.

const PULL_REQUEST =
  /^https:\/\/(github\.com\/([\w-]+)\/([\w.-]+))\/pull\/(\d{1,9})$/;

/** The repo of a pull request by its address, such as `github.com/acme/web`. */
export const repoOf = (url: string | null): string | undefined =>
  url?.match(PULL_REQUEST)?.[1]?.toLowerCase();

/** Whether this is the address of a pull request in this repo. */
export const isIn = (repo: string, url: string): boolean =>
  repoOf(url) === repo.toLowerCase();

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

/** What a merge, a revert and running checks again need. */
const CHANGES = { contents: "write", pull_requests: "write", actions: "write" };

/**
 * GitHub for one pull request, for one step. It can only look. With
 * `changes`, it can do what a merge needs, in that repo and no other.
 */
export async function hubOf(userId: string, url: string, changes = false) {
  const [, , owner, name, number] = url.match(PULL_REQUEST) ?? [];
  if (!owner || !name) throw new Error("That's no pull request.");
  const limits = { repositories: [name], permissions: CHANGES };
  const context = toolContext(userId, github);
  const { client } = await connect(context, changes ? limits : "look");
  return { client, repo: { owner, name }, number: Number(number) };
}
