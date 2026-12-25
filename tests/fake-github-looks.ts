import { LOG_HOST } from "./fake-github";
import {
  branches,
  commitAt,
  LABELS,
  type Look,
  PICTURE,
  SETUP,
  tags,
  workflows,
} from "./fake-github-changes";
import * as data from "./fake-github-data";

/** What the fake GitHub shows to somebody who looks around in the repo. */

const json = (body: unknown, status = 200) => Response.json(body, { status });
const notFound = () => json({ message: "Not Found" }, 404);

/** The App can see it, and nobody pushed anything to it yet. */
export const EMPTY_REPO = "octo/empty";

const pageOf = <T>(rows: T[], query: URLSearchParams) => {
  const size = Number(query.get("per_page"));
  const from = (Number(query.get("page") ?? 1) - 1) * size;
  return rows.slice(from, from + size);
};

const dated = (name: string, minute: number) => ({
  name,
  date: data.time(minute),
});

/** Newest first, all on main. Every third one is a bot's. */
const history = Array.from({ length: 5 }, (_, index) => ({
  sha: String(index).repeat(40),
  html_url: `https://github.com/${data.REPO}/commit/${index}`,
  author:
    index % 3 === 2 ? { login: "helper[bot]", type: "Bot" } : { login: "mona" },
  commit: {
    message: `Change ${index}\n\nWith a reason.`,
    author: dated("Mona", 9 - index),
    committer: dated("GitHub", 9 - index),
  },
}));

const LONG_PATCH = "+".repeat(90_000);
const patched = (filename: string, patch?: string) => ({
  ...{ filename, patch, status: "modified", additions: 1, deletions: 0 },
});

/** A file over 1 MB, which GitHub only sends by itself. */
export const BIG = "é line\n".repeat(150_000);

export const EMPTY_FILE = "empty.txt";

const root = [
  ["docs", "dir", 0],
  ["docs-old", "dir", 0],
  ["big.txt", "file", Buffer.byteLength(BIG)],
  ["logo.png", "file", PICTURE.length],
].map(([path, type, size]) => ({
  ...{ name: path, path, type, size },
  sha: `${type}-${path}`,
}));

const tree = [
  { path: "big.txt", type: "blob", size: Buffer.byteLength(BIG) },
  { path: "docs", type: "tree" },
  { path: "docs-old", type: "tree" },
  { path: "docs-old/a.md", type: "blob", size: 1 },
  { path: "docs/old", type: "tree" },
  { path: "docs/old/b.md", type: "blob", size: 2 },
  { path: "docs/setup.md", type: "blob", size: SETUP.length },
  { path: "vendor", type: "commit" },
];

export const LOOKS_AROUND: Look[] = [
  [
    /^commits$/,
    "contents",
    (_, query) => {
      const ref = query.get("sha");
      if (ref && !commitAt(ref)) return notFound();
      const author = query.get("author");
      const since = query.get("since");
      const found = history.filter(
        (each) =>
          (!author || each.author.login === author) &&
          (!since ||
            Date.parse(each.commit.committer.date) > Date.parse(since)),
      );
      // Only the newest one changes a file with a path.
      return json(pageOf(query.has("path") ? found.slice(0, 1) : found, query));
    },
  ],
  [
    /^commits\/([^/]+)$/,
    "contents",
    ([ref = ""], _query, request) => {
      const found = commitAt(ref === "HEAD" ? "main" : ref);
      if (!found) return notFound();
      if (request.headers.get("accept") === "application/vnd.github.sha") {
        return new Response(found.sha);
      }
      const { message } = found.commit;
      const files = [
        patched("a.ts", "+a"),
        patched("long.ts", LONG_PATCH),
        patched("longer.ts", LONG_PATCH),
        patched("logo.png"),
        patched("z.ts", "+z"),
      ];
      return json({
        ...found,
        // GitHub knows no account for it.
        author: {},
        commit: {
          message,
          author: dated("Ada", 1),
          committer: dated("Ada", 1),
        },
        parents: [{ sha: "0".repeat(40) }],
        ...{ stats: { additions: 5, deletions: 0, total: 5 }, files },
      });
    },
  ],
  [
    /^contents$/,
    "contents",
    (_, query) =>
      commitAt(query.get("ref") ?? "main") ? json(root) : notFound(),
  ],
  [
    /^contents\/(big\.txt|empty\.txt)$/,
    "contents",
    ([path], query, request) => {
      if (!commitAt(query.get("ref") ?? "main")) return notFound();
      const text = path === EMPTY_FILE ? "" : BIG;
      if (request.headers.get("accept") === "application/vnd.github.raw+json") {
        return new Response(text);
      }
      const encoding = path === EMPTY_FILE ? "base64" : "none";
      const size = Buffer.byteLength(text);
      return json({ type: "file", sha: "blob", size, content: "", encoding });
    },
  ],
  [
    /^git\/trees\/([^/]+)$/,
    "contents",
    ([sha = ""], query) =>
      commitAt(sha) && query.get("recursive") === "1"
        ? json({ sha, tree, truncated: false })
        : notFound(),
  ],
  [
    /^labels$/,
    "issues",
    (_, query) =>
      json(
        pageOf(
          LABELS.map((name, index) => ({
            ...{ id: index, name, color: "ff0000" },
            description: index === 0 ? "Something is broken" : null,
          })),
          query,
        ),
      ),
  ],
  [
    /^actions\/workflows$/,
    "actions",
    (_, query) =>
      json({
        total_count: workflows.length,
        workflows: pageOf(workflows, query),
      }),
  ],
  [
    /^actions\/runs\/(\d+)\/jobs$/,
    "actions",
    ([run = ""]) => {
      const jobs = data.jobs[run];
      return jobs ? json({ total_count: jobs.length, jobs }) : notFound();
    },
  ],
  [
    /^actions\/jobs\/(\d+)\/logs$/,
    "actions",
    ([job]) => {
      if (job === "4") return json({ message: "SECRET-DETAIL" }, 410);
      const host = job === "3" ? "logs.example.com" : LOG_HOST;
      const location = `https://${host}/${job}?sig=SECRET-SIGNATURE`;
      return new Response(null, { status: 302, headers: { location } });
    },
  ],
];

const stamp = (line: string, index: number) =>
  `2026-01-01T00:00:${10 + (index % 50)}.1234567Z ${line}`;

function logOf(job: string): string {
  const broken = [
    "##[group]Run bun test",
    ...Array.from({ length: 300 }, (_, index) => `test ${index} passed`),
    "\u001b[31m✗ ädd works\u001b[0m",
    "##[error]Process completed with exit code 1.",
    "Post job cleanup.",
    "Done.",
  ];
  const lines = job === "2" ? ["Building", "Built."] : broken;
  return `\uFEFF${lines.map(stamp).join("\r\n")}\r\n`;
}

/** Where GitHub keeps the logs. Its addresses are signed, and it refuses any other credential. */
export function answerLog(request: Request): Response {
  const { pathname, searchParams } = new URL(request.url);
  if (request.headers.has("authorization"))
    return new Response("", { status: 400 });
  if (searchParams.get("sig") !== "SECRET-SIGNATURE") {
    return new Response("", { status: 403 });
  }
  const bytes = Buffer.from(logOf(pathname.split("/").at(-1) ?? ""));
  // In pieces that end anywhere, also within a letter.
  const pieces = Array.from(
    { length: Math.ceil(bytes.length / 101) },
    (_, at) => bytes.subarray(at * 101, (at + 1) * 101),
  );
  return new Response(
    new ReadableStream({
      pull(controller) {
        const piece = pieces.shift();
        if (piece) controller.enqueue(new Uint8Array(piece));
        else controller.close();
      },
    }),
  );
}

/** A page from the end, as `last` and `before` ask for. A cursor is a row's place. */
function lastOf<T>(rows: T[], { limit, before }: Record<string, unknown>) {
  const end = before ? Number(before) : rows.length;
  const start = Math.max(0, end - Number(limit));
  return {
    totalCount: rows.length,
    nodes: rows.slice(start, end),
    pageInfo: { hasPreviousPage: start > 0, startCursor: String(start) },
  };
}

const url = (part: string) => `https://github.com/${data.REPO}/pull/3#${part}`;
const comment = (index: number, login = "hubot") => ({
  author: data.user(login),
  ...{ body: `Reply ${index}`, createdAt: data.time(index) },
  url: url(`r${index}`),
});

const reviews = ["COMMENTED", "CHANGES_REQUESTED", "APPROVED"].map(
  (state, index) => ({
    author: data.user("hubot"),
    ...{ state, body: index === 1 ? "Please rename it." : "" },
    submittedAt: data.time(index),
    url: url(`review-${index}`),
  }),
);

const thread = (line: number | null, isResolved: boolean, replies: number) => ({
  ...{ isResolved, isOutdated: line === null, path: "a.ts" },
  ...{ line, originalLine: 7 },
  comments: {
    totalCount: replies,
    nodes: Array.from({ length: Math.min(replies, 50) }, (_, index) =>
      comment(index),
    ),
  },
});
/** Two pages. */
const threads = [
  [thread(3, true, 1), thread(null, false, 2)],
  [thread(12, false, 60)],
];

const refsOf = (rows: Record<string, { sha: string; message: string }>) =>
  Object.entries(rows).map(([name, { sha, message }], index) => ({
    name,
    target: {
      oid: sha,
      committedDate: data.time(index),
      messageHeadline: message.split("\n")[0],
    },
  }));

export const LOOK_QUERIES: Record<
  string,
  { needs: string[]; answer(variables: Record<string, unknown>): unknown }
> = {
  ListRefs: {
    needs: ["contents"],
    answer({ prefix, part, limit, order }) {
      const { field, direction } = Object(order);
      const isTags = prefix === "refs/tags/";
      const expected = isTags ? "TAG_COMMIT_DATE DESC" : "ALPHABETICAL ASC";
      if (`${field} ${direction}` !== expected) throw new Error("Other order.");
      const all = isTags
        ? refsOf(tags)
            .toReversed()
            // One with a text of its own.
            .map((tag, index) =>
              index === 0
                ? { ...tag, target: { oid: "tag", target: tag.target } }
                : tag,
            )
        : refsOf(branches).toSorted((a, b) => a.name.localeCompare(b.name));
      const found = all.filter(({ name }) => name.includes(String(part ?? "")));
      const refs = {
        nodes: found.slice(0, Number(limit)),
        pageInfo: { hasNextPage: found.length > Number(limit) },
      };
      return { repository: { defaultBranchRef: { name: "main" }, refs } };
    },
  },
  ListComments: {
    needs: ["issues"],
    answer({ number, ...page }) {
      const comments =
        number === 3
          ? [comment(1), comment(2, "mona")]
          : data.issues.find((each) => each.number === number)?.comments;
      return (
        comments && {
          repository: {
            issueOrPullRequest: { comments: lastOf(comments, page) },
          },
        }
      );
    },
  },
  ListPrReviews: {
    needs: ["pull_requests"],
    answer: ({ number, ...page }) =>
      number === 3
        ? {
            repository: { pullRequest: { reviews: lastOf(reviews, page) } },
          }
        : undefined,
  },
  ListPrThreads: {
    needs: ["pull_requests"],
    answer({ number, after }) {
      if (number !== 3) return undefined;
      const pageInfo = {
        hasNextPage: !after,
        endCursor: after ? null : "next",
      };
      const nodes = threads[after ? 1 : 0];
      const reviewThreads = { nodes, pageInfo };
      return { repository: { pullRequest: { reviewThreads } } };
    },
  },
};
