import { connect, getPr, github } from "@agent-tools/github";
import { toolContext } from "../calls/tool-context";

// The only file of the queue that gets to the owner's GitHub. It only looks.

const PULL_REQUEST =
  /^https:\/\/(github\.com\/([\w-]+)\/([\w.-]+))\/pull\/(\d{1,9})$/;

/** Whether this is the address of a pull request in this repo, such as `github.com/acme/web`. */
export const isIn = (repo: string, url: string): boolean =>
  url.match(PULL_REQUEST)?.[1]?.toLowerCase() === repo.toLowerCase();

/** What became of a pull request. Throws when GitHub can't say: then nobody knows. */
export async function pullRequestNow(
  userId: string,
  url: string,
): Promise<"merged" | "open" | "closed"> {
  const [, , owner, name, number] = url.match(PULL_REQUEST) ?? [];
  if (!owner || !name) throw new Error("That's no pull request.");
  const { client } = await connect(toolContext(userId, github), "look");
  const ref = { repo: { owner, name }, number: Number(number) };
  const { state } = await getPr(client, ref);
  return state === "MERGED" ? "merged" : state === "OPEN" ? "open" : "closed";
}
