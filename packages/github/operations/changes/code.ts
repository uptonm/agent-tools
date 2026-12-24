import { type Plan, pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../../client";
import { nameOf, pathOf, type Repo } from "../../refs";
import { compareLines, count } from "./describe";
import { openRepo, refuse } from "./open-repo";

const commitSchema = z.object({
  sha: z.string(),
  html_url: z.url(),
  commit: z.object({ message: z.string() }),
});

const titleOf = (message: string) => message.split("\n")[0] ?? "";

/** A branch, a tag or a commit's ID, as the commit it stands for. */
async function findCommit(client: GithubClient, repo: Repo, ref: string) {
  const { sha, commit } = await client.get({
    path: `${pathOf(repo)}/commits/${pathPart(ref)}`,
    what: `branch, tag or commit ${ref} in ${nameOf(repo)}`,
    response: commitSchema,
  });
  return { sha, label: `commit ${sha} "${titleOf(commit.message)}"` };
}

const branchPath = (repo: Repo, branch: string) =>
  `${pathOf(repo)}/branches/${pathPart(branch)}`;

const branchName = (repo: Repo, branch: string) =>
  `branch ${branch} in ${nameOf(repo)}`;

export async function planBranch(
  client: GithubClient,
  repo: Repo,
  branch: string,
  asked?: string,
): Promise<Plan> {
  const { label, defaultBranch } = await openRepo(client, repo);
  const from = asked ?? defaultBranch;
  const [commit, isThere] = await Promise.all([
    findCommit(client, repo, from),
    client.exists(branchPath(repo, branch), branchName(repo, branch)),
  ]);
  if (isThere) throw refuse(`${nameOf(repo)} has a branch ${branch} already.`);
  return {
    description: [
      `This adds the branch ${branch} to ${label}. It starts from ${from}, at ${commit.label}.`,
      "Builds that run for every new branch start for it too.",
    ].join("\n"),
    async apply() {
      await client.change({
        method: "POST",
        path: `${pathOf(repo)}/git/refs`,
        what: branchName(repo, branch),
        body: { ref: `refs/heads/${branch}`, sha: commit.sha },
      });
      return { branch, sha: commit.sha };
    },
  };
}

export async function planBranchRemoval(
  client: GithubClient,
  repo: Repo,
  branch: string,
): Promise<Plan> {
  const { label, defaultBranch } = await openRepo(client, repo);
  if (branch === defaultBranch) {
    throw refuse(`${branch} is the default branch of ${nameOf(repo)}.`);
  }
  const found = await client.get({
    path: branchPath(repo, branch),
    what: branchName(repo, branch),
    response: z.object({ protected: z.boolean(), commit: commitSchema }),
  });
  if (found.protected) {
    throw refuse(`${branch} is protected in ${nameOf(repo)}.`);
  }
  const { sha } = found.commit;
  const { ahead_by } = await client.get({
    path: `${pathOf(repo)}/compare/${pathPart(defaultBranch)}...${sha}?per_page=1`,
    what: branchName(repo, branch),
    response: z.object({ ahead_by: z.int() }),
  });
  return {
    description: [
      `This deletes the branch ${branch} from ${label}. Its last commit is ${sha} "${titleOf(found.commit.commit.message)}".`,
      ahead_by === 0
        ? `All its commits are in ${defaultBranch} too.`
        : `${count(ahead_by, "commit")} of it ${ahead_by === 1 ? "isn't" : "aren't"} in ${defaultBranch}. A pull request that was squashed when it was merged looks like this too.`,
      "GitHub closes any open pull request from this branch.",
    ].join("\n"),
    async apply() {
      await client.change({
        method: "DELETE",
        // The slashes in a branch's name are part of the address here.
        path: `${pathOf(repo)}/git/refs/heads/${branch.split("/").map(pathPart).join("/")}`,
        what: branchName(repo, branch),
      });
      return { deleted: branch, sha };
    },
  };
}

const fileSchema = z.object({
  type: z.string(),
  sha: z.string(),
  size: z.int(),
  /** Empty for a file over 1 MB. */
  content: z.string().default(""),
  encoding: z.string().default("none"),
});

/** GitHub answers with a list for a folder. */
const foundSchema = z.union([fileSchema, z.array(z.unknown())]);

/** Not the text of a picture or a program. */
function readText({ content, encoding, size }: z.output<typeof fileSchema>) {
  if (encoding !== "base64") return undefined;
  const bytes = Buffer.from(content, "base64");
  if (bytes.length !== size) return undefined;
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    return undefined;
  }
}

const WORKFLOWS = /^\.github\/(workflows|actions)\//i;

export interface NewFile {
  path: string;
  content: string;
  message: string;
  branch?: string | undefined;
}

export async function planFile(
  client: GithubClient,
  repo: Repo,
  { path, content, message, branch: asked }: NewFile,
): Promise<Plan> {
  const { label, defaultBranch } = await openRepo(client, repo);
  const branch = asked ?? defaultBranch;
  const what = `${path} on ${branch} in ${nameOf(repo)}`;
  const address = `${pathOf(repo)}/contents/${path.split("/").map(pathPart).join("/")}`;
  // First, because GitHub answers the same for a file and a branch that aren't there.
  await client.get({
    path: branchPath(repo, branch),
    what: branchName(repo, branch),
    response: z.object({ name: z.string() }),
  });
  const query = new URLSearchParams({ ref: `refs/heads/${branch}` });
  const found = await client.find({
    path: `${address}?${query}`,
    what,
    response: foundSchema,
  });
  if (Array.isArray(found)) throw refuse(`${path} is a folder.`);
  if (found && found.type !== "file") {
    throw refuse(`${path} is a ${found.type}, and only files can be written.`);
  }
  const before = found && readText(found);
  if (before === content) throw refuse(`${what} says exactly that already.`);
  return {
    description: [
      `This ${found ? "replaces" : "adds"} ${path} with a commit on ${branch} in ${label}: "${titleOf(message)}".`,
      ...(branch === defaultBranch
        ? [
            `${branch} is the default branch. If a commit on it starts a deploy, this goes live.`,
          ]
        : []),
      ...(WORKFLOWS.test(path)
        ? ["GitHub Actions runs this file, and it can use the repo's secrets."]
        : []),
      found && before === undefined
        ? `The file there now isn't text that can be shown. It has ${found.size} bytes, and would be gone.`
        : compareLines(before ?? "", content),
    ].join("\n"),
    async apply() {
      // With the ID of the file that was looked at, GitHub refuses when it changed since.
      const { commit } = await client.change({
        method: "PUT",
        path: address,
        what,
        body: {
          ...{ message, branch, sha: found?.sha },
          content: Buffer.from(content).toString("base64"),
        },
        response: z.object({
          commit: z.object({ sha: z.string(), html_url: z.url() }),
        }),
      });
      return { path, branch, commit: commit.sha, url: commit.html_url };
    },
  };
}

export interface NewRelease {
  tag: string;
  target?: string | undefined;
  name?: string | undefined;
  notes?: string | undefined;
  draft: boolean;
  prerelease: boolean;
}

export async function planRelease(
  client: GithubClient,
  repo: Repo,
  { tag, target, name, notes, draft, prerelease }: NewRelease,
): Promise<Plan> {
  const { label, defaultBranch } = await openRepo(client, repo);
  const root = pathOf(repo);
  const [isReleased, hasTag] = await Promise.all([
    client.exists(
      `${root}/releases/tags/${pathPart(tag)}`,
      `release ${tag} in ${nameOf(repo)}`,
    ),
    client.exists(
      `${root}/git/ref/tags/${tag.split("/").map(pathPart).join("/")}`,
      `tag ${tag} in ${nameOf(repo)}`,
    ),
  ]);
  if (isReleased) throw refuse(`${nameOf(repo)} has a release ${tag} already.`);
  if (hasTag && target) {
    throw refuse(`The tag ${tag} is there already, so leave out the target.`);
  }
  const from = hasTag ? tag : (target ?? defaultBranch);
  const commit = await findCommit(client, repo, from);
  const kind = prerelease ? "a pre-release" : "a release";
  return {
    description: [
      `This ${draft ? `saves a draft of ${kind}` : `publishes ${kind}`} in ${label}: ${tag}, at ${commit.label}.`,
      hasTag ? "The tag is there already." : `It also adds the tag ${tag}.`,
      draft
        ? "Only people who can change the repo see a draft."
        : "GitHub mails it to everyone who follows the releases, and workflows that wait for one start.",
    ].join("\n"),
    async apply() {
      const release = await client.change({
        method: "POST",
        path: `${root}/releases`,
        what: `releases in ${nameOf(repo)}`,
        body: {
          ...{ tag_name: tag, name: name ?? tag, body: notes },
          ...{ draft, prerelease },
          ...(!hasTag && { target_commitish: commit.sha }),
        },
        response: z.object({ id: z.int(), html_url: z.url() }),
      });
      return { id: release.id, tag, sha: commit.sha, url: release.html_url };
    },
  };
}
