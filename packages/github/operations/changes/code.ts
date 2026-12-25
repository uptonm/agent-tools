import { count, type Plan, pathPart, refuse } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../../client";
import { contentsPath, nameOf, pathOf, type Repo } from "../../refs";
import { foundSchema, readText } from "../file";
import { compareLines } from "./describe";
import { openRepo } from "./open-repo";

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

/** After a branch got a new name, GitHub answers with that one for the old name too. */
const branchSchema = z.object({ name: z.string() });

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
    response: branchSchema.extend({
      protected: z.boolean(),
      commit: commitSchema,
    }),
  });
  if (found.name !== branch) {
    throw refuse(`${branch} is called ${found.name} now in ${nameOf(repo)}.`);
  }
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

/** The rules that let a single commit onto a branch. Any other, also a new one, may want a pull request or passed checks first. */
const LET_COMMITS_IN = [
  "creation",
  "deletion",
  "non_fast_forward",
  "required_linear_history",
  "required_signatures",
  "copilot_code_review",
];

/**
 * A repo's rules can let the App past, as this one's do for Specs, and then
 * GitHub takes any commit of it. So this asks for the rules and keeps to them.
 */
async function keepToRules(client: GithubClient, repo: Repo, branch: string) {
  const rules = await client.get({
    path: `${pathOf(repo)}/rules/branches/${pathPart(branch)}?per_page=100`,
    what: `rules for ${branchName(repo, branch)}`,
    response: z.array(z.object({ type: z.string() })),
  });
  const against = rules.find(({ type }) => !LET_COMMITS_IN.includes(type));
  if (against) {
    throw refuse(
      `A rule of ${nameOf(repo)} keeps single commits off ${branch}: ${against.type}. Use github_write_file on another branch, and a pull request.`,
    );
  }
}

const WORKFLOWS = /^\.github\/(workflows|actions)\//i;

export interface NewFile {
  path: string;
  content: string;
  message: string;
  /** Not the default one. Without it, the file goes straight onto that. */
  branch?: string | undefined;
}

export async function planFile(
  client: GithubClient,
  repo: Repo,
  { path, content, message, branch: asked }: NewFile,
): Promise<Plan> {
  const { label, defaultBranch } = await openRepo(client, repo);
  const wanted = asked ?? defaultBranch;
  const address = contentsPath(repo, path);
  // First, because GitHub answers the same for a file and a branch that aren't there.
  // From here on, only the name that GitHub says counts, or the default branch could pass for another.
  const { name: branch } = await client.get({
    path: branchPath(repo, wanted),
    what: branchName(repo, wanted),
    response: branchSchema,
  });
  if (asked && branch === defaultBranch) {
    throw refuse(
      `${branch} is the default branch of ${nameOf(repo)}. Use another one and a pull request, or github_write_file_to_default_branch.`,
    );
  }
  if (branch === defaultBranch) await keepToRules(client, repo, branch);
  const what = `${path} on ${branch} in ${nameOf(repo)}`;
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
        ? ["If a commit on the default branch starts a deploy, this goes live."]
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
