import { z } from "zod";
import * as data from "./fake-github-data";

/**
 * What the fake GitHub does for tools that change something: what they look at
 * first, and the changes. It checks each change as strictly as it can and
 * writes it down, but keeps nothing, so every test finds the same repo.
 */

export interface Change {
  method: string;
  /** After the repo, such as "issues/12/labels". */
  path: string;
  body: unknown;
}

type Permissions = Record<string, string>;

const json = (body: unknown, status = 200, headers = {}) =>
  Response.json(body, { status, headers });
const notFound = () => json({ message: "Not Found" }, 404);
const refuse = (status: number, message: string) => json({ message }, status);

const REPO_URL = `https://github.com/${data.REPO}`;
export const LABELS = ["bug", "help wanted", "v2/later"];
export const PEOPLE = ["hubot", "mona"];

const SHA = (letter: string) => letter.repeat(40);
const commit = (sha: string, message: string) => ({
  sha,
  html_url: `${REPO_URL}/commit/${sha}`,
  commit: { message },
});

/** By name. `ahead` is how many commits aren't in `main`. */
/** The kinds of rules on each branch. A test that adds some takes them away again. */
export const rules: Record<string, string[]> = {};

export const branches: Record<
  string,
  { sha: string; message: string; ahead: number; protected?: true }
> = {
  main: { sha: SHA("a"), message: "Fix the header\n\nIt was off.", ahead: 0 },
  "feature/x": { sha: SHA("b"), message: "Add x", ahead: 2 },
  old: { sha: SHA("c"), message: "Add old", ahead: 0 },
  release: { sha: SHA("d"), message: "Release", ahead: 1, protected: true },
};
/** What a branch was called before. GitHub sends whoever asks for that one to the new name. */
const FORMER: Record<string, string> = { master: "main", older: "old" };
export const tags: Record<string, { sha: string; message: string }> = {
  "v1.0.0": { sha: SHA("e"), message: "Version 1" },
  "v1.1.0": { sha: SHA("f"), message: "Version 1.1" },
};

export const SETUP = ["# Setup", "", "1. Clone it.", "2. Run it.", ""].join(
  "\n",
);
export const PICTURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe]);
const file = (type: string, bytes: Buffer) => ({
  ...{ type, size: bytes.length, encoding: "base64" },
  sha: `blob-${bytes.length}`,
  // GitHub breaks it into lines.
  content: bytes.toString("base64").replace(/(.{60})/g, "$1\n"),
});
const files: Record<string, unknown> = {
  docs: [
    { type: "dir", name: "old", path: "docs/old", size: 0, sha: "tree-old" },
    {
      ...{ type: "file", name: "setup.md", path: "docs/setup.md" },
      sha: `blob-${SETUP.length}`,
      size: SETUP.length,
    },
  ],
  "docs/setup.md": file("file", Buffer.from(SETUP)),
  "logo.png": file("file", PICTURE),
  latest: file("symlink", Buffer.from("")),
};

export const workflows = [
  { id: 1, name: "Deploy", path: "deploy.yml", state: "active" },
  { id: 2, name: "CI", path: "ci.yml", state: "disabled_manually" },
].map((each) => ({ ...each, path: `.github/workflows/${each.path}` }));

/** What only the REST API says about a pull request, by number. The last three aren't in lists. */
const REST_PRS: Record<number, object> = {
  1: {},
  2: { merged: true },
  3: { mergeable_state: "unstable" },
  4: { mergeable_state: "clean", base: "release" },
  5: { draft: true },
  6: { mergeable: false, mergeable_state: "dirty" },
  7: {},
};

function prOf(number: number) {
  const more = REST_PRS[number];
  if (!more) return undefined;
  const listed = data.prs.find((each) => each.number === number);
  const { base = "main", ...fields } = more as { base?: string };
  return {
    number,
    title: listed?.title ?? `Pull request ${number}`,
    body: listed?.body ?? null,
    state: !listed || listed.state === "OPEN" ? "open" : "closed",
    ...{ draft: false, merged: listed?.state === "MERGED" },
    mergeable: listed?.mergeable !== "CONFLICTING",
    head: {
      ref: `branch-${number}`,
      sha: listed?.headRefOid ?? SHA(String(number)),
    },
    base: { ref: base, sha: SHA("a") },
    ...{ commits: 2, changed_files: 3, additions: 40, deletions: 1 },
    html_url: `${REPO_URL}/pull/${number}`,
    ...fields,
  };
}

/** Pull requests are in here too, as on GitHub. */
function issueOf(number: number) {
  const pr = prOf(number);
  if (pr) {
    const { title, body, state, html_url } = pr;
    const { login } = data.issues[0]?.assignees.nodes[0] ?? { login: "" };
    return {
      ...{ number, title, body, state, html_url, state_reason: null },
      ...{ labels: [], assignees: [{ login }], pull_request: {} },
    };
  }
  const issue = data.issues.find((each) => each.number === number);
  return (
    issue && {
      ...{ number, title: issue.title, body: issue.body },
      state: issue.state.toLowerCase(),
      state_reason: issue.stateReason?.toLowerCase() ?? null,
      labels: issue.labels.nodes,
      assignees: issue.assignees.nodes,
      html_url: issue.url,
    }
  );
}

const orNotFound = (found: unknown, status = 200) =>
  found ? json(found, status) : notFound();

export type Look = [
  RegExp,
  needs: string,
  (parts: string[], query: URLSearchParams, request: Request) => Response,
];

export const commitAt = (ref: string) => {
  const known = [...Object.entries(branches), ...Object.entries(tags)];
  const [, found] =
    known.find(([name, { sha }]) => [name, sha].includes(ref)) ?? [];
  return found && commit(found.sha, found.message);
};

const LOOKS: Look[] = [
  [/^issues\/(\d+)$/, "issues", ([id]) => orNotFound(issueOf(Number(id)))],
  [
    /^labels\/([^/]+)$/,
    "issues",
    ([name = ""]) => orNotFound(LABELS.includes(name) && { name }),
  ],
  [
    /^assignees\/([^/]+)$/,
    "issues",
    ([login = ""]) =>
      PEOPLE.includes(login) ? new Response(null, { status: 204 }) : notFound(),
  ],
  [/^pulls\/(\d+)$/, "pull_requests", ([id]) => orNotFound(prOf(Number(id)))],
  [
    /^compare\/([^/]+)\.\.\.([^/]+)$/,
    "contents",
    ([base = "", head = ""]) => {
      // GitHub lists 300 files, and doesn't say that there are more.
      const listed = data.changed[head]?.slice(0, 300);
      if (listed) return json({ ahead_by: 1, files: listed });
      // The other way round: what the main branch has and that commit doesn't. It lists 100 of them.
      if (data.changed[base]) {
        const { since } = data.main;
        const commits = since.slice(0, 100).map((parents) => ({
          parents: Array.from({ length: parents }, () => ({ sha: SHA("a") })),
        }));
        return json({ total_commits: since.length, commits });
      }
      const found = Object.entries(branches).find(
        ([name, { sha }]) => name === head || sha === head,
      );
      if (!found || !branches[base]) return notFound();
      const { ahead } = found[1];
      const changed = Array.from({ length: ahead * 2 }, (_, index) => ({
        filename: `file-${index}.ts`,
      }));
      return json({ ahead_by: ahead, files: changed });
    },
  ],
  [/^commits\/([^/]+)$/, "contents", ([ref = ""]) => orNotFound(commitAt(ref))],
  [
    /^branches\/([^/]+)$/,
    "contents",
    ([asked = ""]) => {
      const name = FORMER[asked] ?? asked;
      const found = branches[name];
      return orNotFound(
        found && {
          ...{ name, protected: found.protected ?? false },
          commit: commit(found.sha, found.message),
        },
      );
    },
  ],
  // GitHub lists them all, also those that let the App past.
  [
    /^rules\/branches\/([^/]+)$/,
    "metadata",
    ([name = ""]) => json((rules[name] ?? []).map((type) => ({ type }))),
  ],
  [
    /^contents\/(.+)$/,
    "contents",
    ([path = ""], query) => {
      const ref = query.get("ref")?.replace("refs/heads/", "") ?? "main";
      return orNotFound(commitAt(ref) && files[path]);
    },
  ],
  [
    /^releases\/tags\/([^/]+)$/,
    "contents",
    ([tag]) =>
      orNotFound(data.releases.find(({ tag_name }) => tag_name === tag)),
  ],
  [
    /^git\/ref\/tags\/(.+)$/,
    "contents",
    ([tag = ""]) => orNotFound(tags[tag] && { ref: `refs/tags/${tag}` }),
  ],
  [
    /^actions\/workflows\/([^/]+)$/,
    "actions",
    ([ref]) =>
      orNotFound(
        workflows.find(
          ({ id, path }) => String(id) === ref || path.endsWith(`/${ref}`),
        ),
      ),
  ],
  [
    /^actions\/runs\/(\d+)$/,
    "actions",
    ([id]) => orNotFound(data.runs.find((run) => run.id === Number(id))),
  ],
];

const text = z.string().min(1);
const list = z.array(text);
const person = (login: string) => ({ login });

/** Null when nothing comes with it. */
type Send = [
  method: string,
  RegExp,
  needs: string,
  z.ZodType | null,
  // biome-ignore lint/suspicious/noExplicitAny: the schema next to it says what it is.
  (parts: string[], body: any) => Response,
];

const done = (status: number) => () => new Response(null, { status });

const EITHER = "issues=write; pull_requests=write";

const SENDS: Send[] = [
  [
    "POST",
    /^issues$/,
    "issues=write",
    z.strictObject({
      title: text,
      body: text.optional(),
      labels: list,
      assignees: list,
    }),
    (_, { title, body = null, labels, assignees }) =>
      json(
        {
          ...{ number: 13, title, body, state: "open", state_reason: null },
          ...{ labels, assignees: assignees.map(person) },
          html_url: `${REPO_URL}/issues/13`,
        },
        201,
      ),
  ],
  [
    "PATCH",
    /^issues\/(\d+)$/,
    "issues=write",
    z.strictObject({
      title: text.optional(),
      body: text.optional(),
      state: z.enum(["open", "closed"]).optional(),
      state_reason: z.enum(["completed", "not_planned"]).optional(),
    }),
    ([id], body) => {
      const issue = issueOf(Number(id));
      return orNotFound(issue && { ...issue, ...body });
    },
  ],
  [
    "POST",
    /^issues\/(\d+)\/comments$/,
    EITHER,
    z.strictObject({ body: text }),
    ([id]) =>
      json(
        { id: 77, html_url: `${REPO_URL}/issues/${id}#issuecomment-77` },
        201,
      ),
  ],
  [
    "POST",
    /^issues\/(\d+)\/labels$/,
    EITHER,
    z.strictObject({ labels: list }),
    (_, { labels }) => json(labels.map((name: string) => ({ name }))),
  ],
  ["DELETE", /^issues\/(\d+)\/labels\/([^/]+)$/, EITHER, null, () => json([])],
  [
    "POST",
    /^issues\/(\d+)\/assignees$/,
    EITHER,
    z.strictObject({ assignees: list }),
    ([id], { assignees }) => {
      const issue = issueOf(Number(id));
      const all = [...(issue?.assignees ?? []), ...assignees.map(person)];
      return orNotFound(issue && { ...issue, assignees: all }, 201);
    },
  ],
  [
    "DELETE",
    /^issues\/(\d+)\/assignees$/,
    EITHER,
    z.strictObject({ assignees: list }),
    ([id], { assignees }) => {
      const issue = issueOf(Number(id));
      const left = issue?.assignees.filter(
        ({ login }) => !assignees.includes(login),
      );
      return orNotFound(issue && { ...issue, assignees: left });
    },
  ],
  [
    "POST",
    /^pulls$/,
    "pull_requests=write",
    z.strictObject({
      title: text,
      head: text,
      base: text,
      body: text.optional(),
      draft: z.boolean(),
    }),
    (_, { title, head, base, draft }) =>
      title === "Again"
        ? json(
            {
              message: "Validation Failed",
              errors: [{ message: "SECRET-DETAIL: there is one already" }],
            },
            422,
          )
        : json(
            {
              ...prOf(6),
              ...{ number: 7, title, draft },
              head: { ref: head, sha: branches[head]?.sha },
              base: { ref: base, sha: SHA("a") },
              html_url: `${REPO_URL}/pull/7`,
            },
            201,
          ),
  ],
  [
    "PATCH",
    /^pulls\/(\d+)$/,
    "pull_requests=write",
    z.strictObject({
      title: text.optional(),
      body: text.optional(),
      base: text.optional(),
      state: z.enum(["open", "closed"]).optional(),
    }),
    ([id], { base, ...body }) => {
      const pr = prOf(Number(id));
      const into = base ? { base: { ref: base, sha: SHA("a") } } : {};
      return orNotFound(pr && { ...pr, ...body, ...into });
    },
  ],
  [
    "POST",
    /^pulls\/(\d+)\/reviews$/,
    "pull_requests=write",
    z.strictObject({
      event: z.enum(["COMMENT", "REQUEST_CHANGES"]),
      body: text,
      commit_id: text,
    }),
    ([id]) =>
      json({ id: 88, html_url: `${REPO_URL}/pull/${id}#pullrequestreview-88` }),
  ],
  [
    "PUT",
    /^pulls\/(\d+)\/merge$/,
    "contents=write",
    z.strictObject({
      sha: text,
      merge_method: z.enum(["merge", "squash", "rebase"]),
      commit_title: text.optional(),
      commit_message: z.string().optional(),
    }),
    ([id], { sha, merge_method }) => {
      if (data.main.refuses) return refuse(405, data.main.refuses);
      if (sha !== prOf(Number(id))?.head.sha) {
        return refuse(409, "Head branch was modified. Review and try again.");
      }
      return merge_method === "rebase"
        ? refuse(405, "Rebase merges are not allowed on SECRET-DETAIL.")
        : json({ merged: true, sha: SHA("9"), message: "Merged" });
    },
  ],
  [
    "POST",
    /^git\/refs$/,
    "contents=write",
    z.strictObject({ ref: z.string().startsWith("refs/heads/"), sha: text }),
    (_, { ref, sha }) =>
      commitAt(sha)
        ? json({ ref, object: { sha } }, 201)
        : refuse(422, "Object does not exist"),
  ],
  [
    "DELETE",
    /^git\/refs\/heads\/(.+)$/,
    "contents=write",
    null,
    ([name = ""]) =>
      branches[name] ? done(204)() : refuse(422, "Reference does not exist"),
  ],
  [
    "PUT",
    /^contents\/(.+)$/,
    "contents=write",
    z.strictObject({
      message: text,
      branch: text,
      content: z.base64(),
      sha: text.optional(),
    }),
    ([path = ""], { sha }) =>
      (files[path] as { sha?: string } | undefined)?.sha === sha
        ? json({ commit: commit(SHA("8"), "") }, files[path] ? 200 : 201)
        : refuse(409, `${path} does not match ${sha}`),
  ],
  [
    "POST",
    /^releases$/,
    "contents=write",
    z.strictObject({
      tag_name: text,
      name: text,
      body: text.optional(),
      draft: z.boolean(),
      prerelease: z.boolean(),
      target_commitish: text.optional(),
    }),
    (_, { tag_name }) =>
      json({ id: 99, html_url: `${REPO_URL}/releases/tag/${tag_name}` }, 201),
  ],
  [
    "POST",
    /^actions\/workflows\/([^/]+)\/dispatches$/,
    "actions=write",
    z.strictObject({ ref: text, inputs: z.record(z.string(), z.string()) }),
    done(204),
  ],
  [
    "POST",
    /^actions\/runs\/(\d+)\/(rerun|rerun-failed-jobs)$/,
    "actions=write",
    null,
    () => json({}, 201),
  ],
  [
    "POST",
    /^actions\/runs\/(\d+)\/cancel$/,
    "actions=write",
    null,
    () => json({}, 202),
  ],
];

const partsOf = (path: string, pattern: RegExp) =>
  path.match(pattern)?.slice(1).map(decodeURIComponent);

const forbidden = (accepted: string) =>
  json({ message: "Resource not accessible by integration" }, 403, {
    "x-accepted-github-permissions": accepted,
  });

/** For everything that only looks. Undefined for an address that isn't in `looks`. */
export function answerLook(
  request: Request,
  path: string,
  granted: Permissions,
  looks = LOOKS,
): Response | undefined {
  const { searchParams } = new URL(request.url);
  for (const [pattern, needs, answer] of looks) {
    const parts = partsOf(path, pattern);
    if (!parts) continue;
    return granted[needs]
      ? answer(parts, searchParams, request)
      : forbidden(`${needs}=read`);
  }
  return undefined;
}

/** Makes a change, and adds it to `made` when GitHub would have. */
export async function answerChange(
  request: Request,
  path: string,
  granted: Permissions,
  made: Change[],
): Promise<Response> {
  const { method } = request;
  for (const [verb, pattern, accepted, schema, answer] of SENDS) {
    const parts = verb === method && partsOf(path, pattern);
    if (!parts) continue;
    const may = accepted
      .split("; ")
      .some((each) => granted[each.replace("=write", "")] === "write");
    if (!may) return forbidden(accepted);
    // GitHub asks for this one only when the file is a workflow.
    const isWorkflow = parts[0]?.startsWith(".github/workflows/");
    if (isWorkflow && granted.workflows !== "write") {
      return forbidden("contents=write,workflows=write");
    }
    const sent = await request.text();
    if (!schema && sent) throw new Error(`${method} ${path} takes no body.`);
    const body = schema ? schema.parse(JSON.parse(sent)) : null;
    const response = answer(parts, body);
    if (response.ok) made.push({ method, path, body });
    return response;
  }
  throw new Error(`The fake can't ${method} ${path}.`);
}
