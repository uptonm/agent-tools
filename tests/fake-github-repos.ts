import { createHash } from "node:crypto";
import { z } from "zod";
import { OWNER } from "./fake-github-data";

/**
 * Repos of the fake GitHub that keep their files, for whoever copies them. A
 * push makes a commit, and each file and folder has an ID of what's in it, as
 * in Git. Without any, the fake shows the one repo in fake-github-data.ts.
 */

type Permissions = Record<string, string>;

const json = (body: unknown, status = 200) => Response.json(body, { status });
const notFound = () => json({ message: "SECRET-DETAIL" }, 404);
const hash = (kind: string, bytes: Buffer) =>
  createHash("sha1")
    .update(`${kind} ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");

interface File {
  readonly bytes: Buffer;
  readonly mode: string;
}

interface Commit {
  readonly sha: string;
  readonly by: string;
  readonly at: Date;
  readonly message: string;
  readonly files: ReadonlyMap<string, File>;
  /** The last commit of what else came in with it. */
  readonly other?: string | undefined;
}

/** How a repo takes a pull request over. */
type Way = "squash" | "merge";

interface Pull {
  readonly number: number;
  readonly head: string;
  readonly base: string;
  /** The ID of the fork that its branch is in. Null once that's deleted. */
  readonly fork?: number | null;
  readonly html_url: string;
  title: string;
  body: string;
  state: "open" | "closed";
  /** The commit on the main branch that brought it there. */
  merged: Commit | undefined;
  /** Where its branch was when it was closed. */
  last: string | undefined;
}

/** The one change that GitHub takes as a query: a commit right after another one. As its published schema has it. */
const commitSchema = z.object({
  query: z.string().includes("createCommitOnBranch(input: $input)"),
  variables: z.object({
    path: z.string(),
    input: z.strictObject({
      branch: z.strictObject({
        repositoryNameWithOwner: z.string(),
        branchName: z.string(),
      }),
      expectedHeadOid: z.string(),
      message: z.strictObject({
        headline: z.string().min(1).regex(/^.*$/),
        body: z.string().optional(),
      }),
      fileChanges: z.strictObject({
        additions: z.tuple([
          z.strictObject({ path: z.string(), contents: z.base64() }),
        ]),
      }),
    }),
  }),
});

type NewCommit = z.output<typeof commitSchema>["variables"]["input"];

/** GitHub names the kind of error, and its own words never leave the client. */
const refuseCommit = (type?: string) =>
  json({
    data: { createCommitOnBranch: null },
    errors: [{ ...(type && { type }), message: "SECRET-DETAIL" }],
  });

const newBranchSchema = z.strictObject({
  ref: z.string().startsWith("refs/heads/"),
  sha: z.string(),
});

const movedBranchSchema = z.strictObject({
  sha: z.string(),
  force: z.literal(true),
});

const newTreeSchema = z.strictObject({
  base_tree: z.string(),
  tree: z.tuple([
    z.strictObject({
      path: z.string(),
      mode: z.literal("100644"),
      type: z.literal("blob"),
      content: z.string(),
    }),
  ]),
});

const looseCommitSchema = z.strictObject({
  message: z.string().min(1),
  tree: z.string(),
  parents: z.tuple([z.string()]),
});

const newPullSchema = z.strictObject({
  title: z.string(),
  body: z.string(),
  head: z.string(),
  base: z.string(),
});

const changedPullSchema = z.strictObject({
  title: z.string(),
  body: z.string(),
});

/** GitHub lists no more of one folder, and doesn't say so. */
const MOST_LISTED = 1000;

const blobOf = ({ bytes }: File) => hash("blob", bytes);

/** Everything in a folder. Undefined when there's no such folder. */
function filesIn(files: ReadonlyMap<string, File>, folder: string) {
  const start = folder && `${folder}/`;
  const found = [...files]
    .filter(([path]) => path.startsWith(start))
    .map(([path, file]) => [path.slice(start.length), file] as const);
  return found.length > 0 ? found : undefined;
}

const treeOf = (found: readonly (readonly [string, File])[]) =>
  hash(
    "tree",
    Buffer.from(
      found
        .map(([path, file]) => `${file.mode} ${path} ${blobOf(file)}`)
        .sort()
        .join("\n"),
    ),
  );

const rootOf = (files: ReadonlyMap<string, File>) => treeOf([...files]);

const BOT = "agent-tools[bot]";

export class KeptRepo {
  branch = "main";
  isArchived = false;
  /** Whether the App may see it. */
  isListed = true;
  /** What GitHub says about the last push, when that isn't the truth. */
  saysPushedAt: Date | undefined;
  /** A rule of the repo is against commits on its main branch. */
  isProtected = false;
  /** GitHub's list of the newest commits doesn't have the last one yet. */
  isListBehind = false;
  /** Commits that aren't in the history of the file that they changed, as Git does it after some merges. */
  readonly leftOut = new Set<string>();
  readonly commits: Commit[] = [];
  /** All commits of each other branch. */
  readonly branches = new Map<string, Commit[]>();
  readonly pulls: Pull[] = [];
  /** Commits that no branch has, each after all that come before it. */
  readonly #loose = new Map<string, Commit[]>();
  /** What somebody made for a commit, by its ID. */
  readonly #trees = new Map<string, ReadonlyMap<string, File>>();

  /** How many commits there ever were. */
  #made = 0;

  constructor(
    readonly id: number,
    public name: string,
  ) {}

  /** Null deletes a file. A minute after the last push, unless it says when. */
  push(
    changes: Record<string, string | Buffer | File | null>,
    { by = "mona", at, message = "Change", other }: Partial<Commit> = {},
    commits = this.commits,
  ): string {
    const last = commits.at(-1);
    const files = new Map(last?.files);
    for (const [path, content] of Object.entries(changes)) {
      if (content === null) files.delete(path);
      else {
        const isFile = typeof content === "object" && "mode" in content;
        files.set(
          path,
          isFile ? content : { bytes: Buffer.from(content), mode: "100644" },
        );
      }
    }
    const time =
      at ?? new Date((last?.at.getTime() ?? Date.UTC(2026, 11, 1)) + 60_000);
    const sha = hash("commit", Buffer.from(`${this.id} ${this.#made++}`));
    commits.push({ sha, by, at: time, message, files, other });
    return sha;
  }

  get last() {
    return this.commits.at(-1);
  }

  textOf(path: string) {
    return this.last?.files.get(path)?.bytes.toString();
  }

  blobOf(path: string) {
    const file = this.last?.files.get(path);
    return file && blobOf(file);
  }

  toJson() {
    const pushedAt = this.saysPushedAt ?? this.last?.at;
    return {
      id: this.id,
      name: this.name.split("/")[1],
      full_name: this.name,
      owner: OWNER,
      description: null,
      default_branch: this.branch,
      visibility: "private",
      archived: this.isArchived,
      fork: false,
      html_url: `https://github.com/${this.name}`,
      pushed_at: pushedAt ? `${pushedAt.toISOString().slice(0, 19)}Z` : null,
    };
  }

  /** Undefined when it made the commit. */
  commit({
    branch,
    expectedHeadOid,
    message,
    fileChanges,
  }: NewCommit): Response | undefined {
    const isMain = branch.branchName === this.branch;
    const commits = isMain
      ? this.commits
      : this.branches.get(branch.branchName);
    if (!commits) return refuseCommit("NOT_FOUND");
    if (this.isArchived) return refuseCommit("FORBIDDEN");
    // Only from memory. The site doesn't rely on which of them it is.
    if (commits.at(-1)?.sha !== expectedHeadOid) {
      return refuseCommit("STALE_DATA");
    }
    if (isMain && this.isProtected) return refuseCommit("UNPROCESSABLE");
    const [{ path, contents }] = fileChanges.additions;
    this.push(
      { [path]: Buffer.from(contents, "base64") },
      {
        by: BOT,
        at: new Date(),
        message: [message.headline, message.body].filter(Boolean).join("\n\n"),
      },
      commits,
    );
    return undefined;
  }

  /** What the App itself does there. GitHub's own words never leave the client. */
  change(method: string, path: string, asked: unknown): Response {
    const refuse = (status: number) =>
      json({ message: "SECRET-DETAIL" }, status);
    if (this.isArchived) return refuse(403);

    if (method === "POST" && path === "git/refs") {
      const { ref, sha } = newBranchSchema.parse(asked);
      const name = ref.slice("refs/heads/".length);
      if (this.branches.has(name)) return refuse(422);
      this.branches.set(name, this.upTo(sha));
      return json({ ref }, 201);
    }
    const [, moved] = path.match(/^git\/refs\/heads\/(.+)$/) ?? [];
    if (method === "PATCH" && moved && this.branches.has(moved)) {
      this.branches.set(moved, this.upTo(movedBranchSchema.parse(asked).sha));
      return json({});
    }
    if (method === "POST" && path === "pulls") {
      const pull = newPullSchema.parse(asked);
      const isEmpty =
        this.branches.get(pull.head)?.at(-1)?.sha === this.last?.sha;
      const isThere = this.pulls.some(
        ({ head, state }) => state === "open" && head === pull.head,
      );
      if (isEmpty || isThere || pull.base !== this.branch) return refuse(422);
      const number = this.pulls.length + 1;
      const made: Pull = {
        ...{ ...pull, number, state: "open", merged: undefined },
        ...{ last: undefined },
        html_url: `https://github.com/${this.name}/pull/${number}`,
      };
      this.pulls.push(made);
      return json(this.#pullToJson(made), 201);
    }
    const [, asNumber] = path.match(/^pulls\/(\d+)$/) ?? [];
    const known = this.pulls[Number(asNumber) - 1];
    if (method === "PATCH" && known) {
      Object.assign(known, changedPullSchema.parse(asked));
      return json(this.#pullToJson(known));
    }
    if (method === "POST" && path === "git/trees") {
      const { base_tree, tree } = newTreeSchema.parse(asked);
      const files = new Map(this.#filesOf(base_tree));
      for (const { path: at, mode, content } of tree) {
        files.set(at, { bytes: Buffer.from(content), mode });
      }
      const sha = rootOf(files);
      this.#trees.set(sha, files);
      return json({ sha }, 201);
    }
    if (method === "POST" && path === "git/commits") {
      const { message, tree, parents } = looseCommitSchema.parse(asked);
      const [parent] = parents;
      const commits = this.upTo(parent);
      const sha = hash("commit", Buffer.from(`${this.id} ${this.#made++}`));
      const files = this.#filesOf(tree);
      commits.push({ sha, by: BOT, at: new Date(), message, files });
      this.#loose.set(sha, commits);
      return json({ sha }, 201);
    }
    throw new Error(`The fake can't ${method} ${path}.`);
  }

  /** A commit with all that come before it, wherever it is. Each time a new list. */
  upTo(sha: string): Commit[] {
    const lines = [
      this.commits,
      ...this.branches.values(),
      ...this.#loose.values(),
    ];
    for (const line of lines) {
      const index = line.findIndex((commit) => commit.sha === sha);
      if (index >= 0) return line.slice(0, index + 1);
    }
    throw new Error("There's no such commit.");
  }

  #filesOf(tree: string): ReadonlyMap<string, File> {
    const made = this.#trees.get(tree);
    const all = [this.commits, ...this.branches.values()].flat();
    const files =
      made ?? all.find((commit) => rootOf(commit.files) === tree)?.files;
    if (!files) throw new Error("There's no such tree.");
    return files;
  }

  #pullToJson({ merged, last, head, base, fork = this.id, ...pull }: Pull) {
    const sha = last ?? this.branches.get(head)?.at(-1)?.sha;
    const repo = { id: this.id };
    return {
      ...pull,
      merged_at: merged?.at.toISOString() ?? null,
      merge_commit_sha: merged?.sha ?? null,
      head: { ref: head, sha, repo: fork === null ? null : { id: fork } },
      base: { ref: base, sha: this.last?.sha, repo },
    };
  }

  /** Somebody opens one on GitHub that the site didn't: from a fork, or into another branch. */
  openPull(asked: Pick<Pull, "head" | "base" | "fork">): Pull {
    const number = this.pulls.length + 1;
    const pull: Pull = {
      ...{ ...asked, number, title: "Theirs", body: "", state: "open" },
      ...{ merged: undefined, last: undefined },
      html_url: `https://github.com/${this.name}/pull/${number}`,
    };
    this.pulls.push(pull);
    return pull;
  }

  /** And opens one again that was closed. */
  reopen(pull = this.pulls.at(-1)) {
    if (!pull) throw new Error("There's no pull request.");
    pull.last = undefined;
    pull.state = "open";
  }

  /** The owner turns one down on GitHub. */
  close(pull = this.pulls.at(-1)) {
    if (!pull) throw new Error("There's no pull request.");
    pull.last = this.branches.get(pull.head)?.at(-1)?.sha;
    pull.state = "closed";
  }

  /** The owner takes one over on GitHub: each file that its branch has changed. */
  merge(pull = this.pulls.at(-1), way: Way = "squash") {
    const branch = pull && this.branches.get(pull.head);
    if (!pull || !branch) throw new Error("There's no pull request.");
    const isOnMain = (commit: Commit) => this.commits.includes(commit);
    const own = branch.filter((commit) => !isOnMain(commit));
    const from = branch.findLast(isOnMain)?.files;
    const to = branch.at(-1)?.files;
    const changes: Record<string, File | null> = {};
    for (const path of new Set([
      ...(from?.keys() ?? []),
      ...(to?.keys() ?? []),
    ])) {
      const [before, after] = [from?.get(path), to?.get(path)];
      if (before !== after) changes[path] = after ?? null;
    }
    const messages = own.map(({ message }) => message);
    this.close(pull);
    this.push(changes, {
      ...{ by: "owner", at: new Date() },
      message:
        way === "squash"
          ? [`${pull.title} (#${pull.number})`, ...messages].join("\n\n")
          : `Merge pull request #${pull.number}\n\n${pull.title}`,
    });
    pull.merged = this.last;
  }

  /** After the repo's own address, such as "git/blobs/<id>". */
  answer(path: string, query: URLSearchParams): Response {
    if (path === "") return json(this.toJson());
    if (!this.last) return json({ message: "SECRET-DETAIL" }, 409);
    const at = (ref: string | null) =>
      ref
        ? [this.commits, ...this.branches.values()]
            .flat()
            .find(({ sha }) => sha === ref)
        : this.last;

    if (path === "commits/HEAD") return new Response(this.last.sha);
    if (path === "pulls") {
      const [owner] = this.name.split("/");
      if (query.get("state") !== "all") throw new Error("Only the open ones.");
      const isAsked = ({ head }: Pull) =>
        `${owner}:${head}` === query.get("head");
      const found = this.pulls.filter(isAsked).toReversed();
      return json(found.map((pull) => this.#pullToJson(pull)));
    }
    const [, single] = path.match(/^git\/commits\/(\w+)$/) ?? [];
    if (single) {
      const [commit, parent] = this.upTo(single).toReversed();
      if (!commit) return notFound();
      return json({
        ...{ sha: commit.sha, message: commit.message },
        tree: { sha: rootOf(commit.files) },
        parents: [parent?.sha, commit.other].flatMap((sha) =>
          sha ? [{ sha }] : [],
        ),
      });
    }
    if (path === "commits") {
      const ref = query.get("sha");
      const upTo = ref
        ? this.commits.findIndex(({ sha }) => sha === ref)
        : this.commits.length - (this.isListBehind ? 2 : 1);
      const file = query.get("path");
      const since = new Date(query.get("since") ?? 0);
      const size = Number(query.get("per_page"));
      const from = (Number(query.get("page") ?? 1) - 1) * size;
      const found = this.commits.slice(0, upTo + 1).filter((commit, index) => {
        if (commit.at < since) return false;
        if (!file) return true;
        if (this.leftOut.has(commit.sha)) return false;
        const before = this.commits[index - 1]?.files.get(file);
        const after = commit.files.get(file);
        return (before && blobOf(before)) !== (after && blobOf(after));
      });
      return json(
        found
          .toReversed()
          .slice(from, from + size)
          .map(({ sha, by, at: date, message }) => {
            const signature = { name: by, date: date.toISOString() };
            return {
              sha,
              html_url: `https://github.com/${this.name}/commit/${sha}`,
              author: by.startsWith("app/")
                ? { login: `${by.slice(4)}[bot]`, type: "Bot" }
                : { login: by, type: "User" },
              commit: { message, author: signature, committer: signature },
            };
          }),
      );
    }

    const [, blob] = path.match(/^git\/blobs\/(\w+)$/) ?? [];
    if (blob) {
      const file = this.commits
        .flatMap(({ files }) => [...files.values()])
        .find((each) => blobOf(each) === blob);
      if (!file) return notFound();
      const { bytes } = file;
      const content = bytes.toString("base64").replace(/(.{60})/g, "$1\n");
      return json({
        ...{ sha: blob, size: bytes.length, content, encoding: "base64" },
      });
    }

    const [, tree] = path.match(/^git\/trees\/(\w+)$/) ?? [];
    if (tree) {
      if (query.get("recursive") !== "1") throw new Error("Not recursive.");
      for (const { files } of this.commits) {
        // Every folder, however deep.
        const folders = new Set(
          [...files.keys()].flatMap((each) =>
            each
              .split("/")
              .slice(0, -1)
              .map((_, at, parts) => parts.slice(0, at + 1).join("/")),
          ),
        );
        for (const folder of folders) {
          const found = filesIn(files, folder);
          if (!found || treeOf(found) !== tree) continue;
          return json({
            sha: tree,
            tree: found.map(([each, file]) => ({
              ...{ path: each, mode: file.mode, type: "blob" },
              ...{ sha: blobOf(file), size: file.bytes.length },
            })),
            truncated: false,
          });
        }
      }
      return notFound();
    }

    const [, folder] = path.match(/^contents\/?(.*)$/) ?? [];
    if (folder !== undefined) {
      const files = at(query.get("ref"))?.files;
      const file = files?.get(folder);
      if (file) {
        const content = file.bytes.toString("base64");
        const size = file.bytes.length;
        return json({
          ...{ type: "file", path: folder, sha: blobOf(file), size, content },
          encoding: "base64",
        });
      }
      const found = files && filesIn(files, folder);
      if (!found) return notFound();
      const names = new Set(found.map(([each]) => each.split("/")[0] ?? ""));
      return json(
        [...names].slice(0, MOST_LISTED).map((name) => {
          const inside = found.find(([each]) => each === name)?.[1];
          const whole = folder ? `${folder}/${name}` : name;
          const within = filesIn(files, whole) ?? [];
          return {
            ...{ name, path: whole, type: inside ? "file" : "dir" },
            size: inside?.bytes.length ?? 0,
            sha: inside ? blobOf(inside) : treeOf(within),
          };
        }),
      );
    }
    throw new Error(`The fake can't show ${path} of a repo that keeps files.`);
  }
}

/** All repos of the account that keep their files. */
export class KeptRepos {
  readonly #repos: KeptRepo[] = [];
  /** Runs before each answer, with the path that was asked for. What it returns is the answer. */
  before:
    | ((path: string) => Promise<Response | undefined> | Response | undefined)
    | undefined;

  add(name: string, files?: Record<string, string>): KeptRepo {
    const repo = new KeptRepo(9000 + this.#repos.length, name);
    this.#repos.push(repo);
    if (files) repo.push(files);
    return repo;
  }

  find(name: string) {
    return this.#repos.find((repo) => repo.name === name);
  }

  /** All that the App may see. */
  list() {
    return this.#repos
      .filter(({ isListed }) => isListed)
      .map((repo) => repo.toJson());
  }

  clear() {
    this.#repos.length = 0;
    this.before = undefined;
    this.afterSaving = undefined;
  }

  /** Runs after a file is saved, and what it returns is the answer. */
  afterSaving:
    | (() => Promise<Response | undefined> | Response | undefined)
    | undefined;

  /**
   * Undefined when there are none, and for everything else that isn't about
   * them. `only` is for a token that was made for some of them.
   */
  async answer(
    request: Request,
    granted: Permissions,
    only?: readonly number[],
  ): Promise<Response | undefined> {
    const { url, method } = request;
    const { pathname, searchParams } = new URL(url);
    const isList = pathname === "/installation/repositories";
    if (this.#repos.length === 0) return undefined;
    const isCommit = pathname === "/graphql";
    if (!isList && !isCommit && !pathname.startsWith("/repos/")) {
      return undefined;
    }
    const instead = await this.before?.(pathname);
    if (instead) return instead;
    const listed = this.#repos.filter(
      ({ id, isListed }) => isListed && (!only || only.includes(id)),
    );
    if (isList) {
      const size = Number(searchParams.get("per_page"));
      const from = (Number(searchParams.get("page")) - 1) * size;
      const repositories = listed
        .slice(from, from + size)
        .map((repo) => repo.toJson());
      return json({ total_count: listed.length, repositories });
    }
    if (isCommit) return this.#commit(await request.json(), granted, listed);
    const [, , owner, name, ...rest] = pathname.split("/");
    const repo = listed.find((each) => each.name === `${owner}/${name}`);
    if (!repo) return notFound();
    const path = rest.map(decodeURIComponent).join("/");
    const level = method === "GET" ? "read" : "write";
    const permission = /^pulls\b/.test(path) ? "pull_requests" : "contents";
    if (![level, "write"].includes(granted[permission] ?? "")) {
      return Response.json(
        { message: "SECRET-DETAIL" },
        {
          status: 403,
          headers: {
            "x-accepted-github-permissions": `${permission}=${level}`,
          },
        },
      );
    }
    if (method === "GET") return repo.answer(path, searchParams);
    return repo.change(method, path, await request.json());
  }

  async #commit(
    body: unknown,
    granted: Permissions,
    listed: readonly KeptRepo[],
  ): Promise<Response> {
    // These repos have files and nothing else to ask about.
    if (!JSON.stringify(body).includes("createCommitOnBranch")) {
      return json({ data: null, errors: [{ type: "NOT_FOUND" }] });
    }
    const { path, input } = commitSchema.parse(body).variables;
    const { repositoryNameWithOwner, branchName } = input.branch;
    const repo = listed.find(({ name }) => name === repositoryNameWithOwner);
    if (!repo) return refuseCommit("NOT_FOUND");
    if (granted.contents !== "write") return refuseCommit("FORBIDDEN");
    const refused = repo.commit(input);
    if (refused) return refused;
    const { afterSaving } = this;
    this.afterSaving = undefined;
    const made = (repo.branches.get(branchName) ?? repo.commits).at(-1);
    const file = made?.files.get(path);
    if (!made || !file) throw new Error("The commit isn't there.");
    const commit = {
      oid: made.sha,
      committedDate: `${made.at.toISOString().slice(0, 19)}Z`,
      author: { name: made.by },
      file: { oid: blobOf(file) },
    };
    return (
      (await afterSaving?.()) ??
      json({ data: { createCommitOnBranch: { commit } } })
    );
  }
}
