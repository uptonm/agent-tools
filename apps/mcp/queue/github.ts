import { connect, github } from "@agent-tools/github";
import { toolContext } from "../calls/tool-context";

// The only file of the queue that gets to the owner's GitHub.

const PULL_REQUEST =
  /^https:\/\/(github\.com\/([\w-]+)\/([\w.-]+))\/pull\/(\d{1,9})$/;

/** Whether this is the address of a pull request in this repo, such as `github.com/acme/web`. */
export const isIn = (repo: string, url: string): boolean =>
  url.match(PULL_REQUEST)?.[1]?.toLowerCase() === repo.toLowerCase();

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
