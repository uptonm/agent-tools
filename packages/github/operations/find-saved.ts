import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../client";
import { contentsPath, nameOf, parseRepo, pathOf } from "../refs";
import { foundSchema, readText } from "./file";
import { getRepo } from "./get-repo";
import { listPullsFrom } from "./propose-text";

const PAGE = 100;
const MOST_COMMITS = 1000;
/** Each one that says it's the commit takes a request to see what it did. */
const MOST_CLAIMS = 20;

export interface MaybeInRepo {
  readonly path: string;
  /** The branch of its pull request, if it ever had one. */
  readonly branch: string;
  /** What the message of its own commit has as a line. Others can copy that. */
  readonly line: string;
  /** When it can have been saved at the earliest. */
  readonly since: Date;
  /** The last commit to look at. Left out, it's the newest one on the main branch. */
  readonly upTo?: string | undefined;
  /** Whether it's in this text. */
  readonly isIn: (text: string) => boolean;
}

export type FoundInRepo =
  | { readonly state: "nowhere" | "saved" }
  | {
      /** `reworded` when the pull request was merged without what was approved. */
      readonly state: "proposed" | "reworded" | "closed";
      readonly link: string;
    };

/**
 * What became of a text that the site has tried to save.
 *
 * It's saved when it's in the file at the commit that brought it there, and
 * nothing that somebody wrote about that commit is enough. If there's a pull
 * request, that one alone says how it went. Otherwise it's a commit on the main
 * branch. All of them are looked through, because Git leaves some out of a
 * file's own history after a merge, and then a text would be saved twice.
 *
 * Throws when it can't tell.
 */
export async function findSaved(
  client: GithubClient,
  repoName: string,
  { path, branch, line, since, upTo, isIn }: MaybeInRepo,
): Promise<FoundInRepo> {
  const { nameWithOwner, defaultBranch } = await getRepo(
    client,
    parseRepo(repoName),
  );
  const repo = parseRepo(nameWithOwner);

  async function isInAt(commit: string): Promise<boolean> {
    const file = await client.find({
      path: `${contentsPath(repo, path)}?ref=${commit}`,
      what: `file ${path} in ${nameWithOwner}`,
      response: foundSchema,
    });
    const text = file && !Array.isArray(file) ? readText(file) : undefined;
    return text !== undefined && isIn(text);
  }

  const pulls = await listPullsFrom(client, repo, branch, defaultBranch).catch(
    (error) => {
      // Without that permission, the App can't have opened one either.
      if (error instanceof ToolError && error.code === "unauthorized")
        return [];
      throw error;
    },
  );
  const merged = pulls.filter(({ merged_at }) => merged_at !== null);
  for (const { merge_commit_sha: commit } of merged) {
    if (commit && (await isInAt(commit))) return { state: "saved" };
  }
  const open = pulls.find(({ state }) => state === "open");
  if (open) return { state: "proposed", link: open.html_url };
  const [last] = merged;
  if (last) return { state: "reworded", link: last.html_url };
  const [closed] = pulls;
  if (closed) return { state: "closed", link: closed.html_url };

  const tooMany = () =>
    new ToolError(
      "upstream",
      `${nameWithOwner} has too many commits since then to look through.`,
    );
  let claims = 0;
  for (let page = 1; page <= MOST_COMMITS / PAGE; page++) {
    const query = new URLSearchParams({
      ...{ since: since.toISOString(), per_page: `${PAGE}`, page: `${page}` },
      ...(upTo && { sha: upTo }),
    });
    const commits = await client.get({
      path: `${pathOf(repo)}/commits?${query}`,
      what: `commits in ${nameOf(repo)}`,
      response: z.array(
        z.object({
          sha: z.string(),
          commit: z.object({ message: z.string() }),
        }),
      ),
    });
    for (const { sha, commit } of commits) {
      if (!commit.message.split(/\r?\n/).includes(line)) continue;
      if (++claims > MOST_CLAIMS) throw tooMany();
      if (await isInAt(sha)) return { state: "saved" };
    }
    if (commits.length < PAGE) return { state: "nowhere" };
  }
  throw tooMany();
}
