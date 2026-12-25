import {
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  verify,
} from "node:crypto";
import { z } from "zod";
import { answerChange, answerLook, type Change } from "./fake-github-changes";
import * as data from "./fake-github-data";
import {
  answerLog,
  EMPTY_REPO,
  LOOK_QUERIES,
  LOOKS_AROUND,
} from "./fake-github-looks";
import { KeptRepos } from "./fake-github-repos";

/**
 * Stands in for GitHub, both the website and the API, from the App's point of
 * view. It checks the App's signature, gives out installation tokens, and
 * refuses a request whose permission the App doesn't have, as GitHub does.
 */

type Permissions = Record<string, string>;

interface App {
  id: number;
  slug: string;
  publicKey: string;
  permissions: Permissions;
  setupUrl?: string;
  isPublic: boolean;
  isInstalled: boolean;
  isSuspended: boolean;
}

/** What the tools need. Written out here, so a change to what the App asks for shows up. */
export const PERMISSIONS = {
  metadata: "read",
  contents: "write",
  pull_requests: "write",
  issues: "write",
  actions: "write",
  workflows: "write",
  checks: "read",
  statuses: "read",
};

const OWNER = { id: 1, login: "octo" };

/** The repo with the CLI's releases. */
const CLI_REPO = "/repos/uptonm/agent-tools";

const limitsSchema = z.strictObject({
  repositories: z.array(z.string()).optional(),
  repository_ids: z.array(z.int()).optional(),
  permissions: z.record(z.string(), z.string()),
});
type TokenLimits = z.output<typeof limitsSchema>;

interface CliRelease {
  tag: string;
  files: { name: string; digest: string; sign(): string }[];
}

const querySchema = z.object({
  query: z.string(),
  variables: z.record(z.string(), z.unknown()),
});

const json = (body: unknown, status = 200, headers = {}) =>
  Response.json(body, { status, headers });
const notFound = () => json({ message: "Not Found" }, 404);

/** The words of a search, such as `is:open`, that decide which PRs match. */
function searchPrs(search: string) {
  const words = search.split(" ");
  return data.prs.filter((pr) => {
    const { __typename, login } = Object(pr.author);
    const author = __typename === "Bot" ? `app/${login}` : login;
    return words.every((word) => {
      const [key, value = ""] = word.split(/:(.*)/);
      if (key === "repo") return value === data.REPO;
      if (key === "author") return value === author;
      if (key === "review-requested") return pr.reviewRequests.includes(value);
      if (word === "is:closed") return pr.state !== "OPEN";
      if (word === "is:open") return pr.state === "OPEN";
      if (word === "is:merged") return pr.state === "MERGED";
      if (word === "is:pr" || word === "sort:created-desc") return true;
      throw new Error(`The fake doesn't know ${word}.`);
    });
  });
}

const take = <T>(rows: T[], limit: unknown) => ({
  nodes: rows.slice(0, Number(limit)),
  pageInfo: { hasNextPage: rows.length > Number(limit) },
});

const CHECKS = ["pull_requests", "checks", "statuses", "actions"];

/** Which permissions each query needs, and its answer. Undefined means not found. */
const QUERIES: Record<
  string,
  { needs: string[]; answer(variables: Record<string, unknown>): unknown }
> = {
  ListPrs: {
    needs: ["pull_requests"],
    answer: ({ search, limit }) => ({
      repository: { id: "R_1" },
      search: take(searchPrs(String(search)), limit),
    }),
  },
  GetPr: {
    needs: ["pull_requests"],
    answer({ number }) {
      const pullRequest = data.prs.find((pr) => pr.number === number);
      return pullRequest && { repository: { pullRequest } };
    },
  },
  GetPrChecks: {
    needs: CHECKS,
    answer({ number, after }) {
      const pr = data.prs.find((each) => each.number === number);
      const contexts = data.checkPages[after ? 1 : 0];
      const statusCheckRollup = pr?.statusCheckRollup && { contexts };
      return pr && { repository: { pullRequest: { statusCheckRollup } } };
    },
  },
  PullToMerge: {
    needs: ["pull_requests"],
    answer({ number }) {
      const pullRequest = data.prs.find((pr) => pr.number === number);
      const defaultBranchRef = {
        name: "main",
        target: { oid: data.main.head },
      };
      return pullRequest && { repository: { defaultBranchRef, pullRequest } };
    },
  },
  CommitChecks: {
    needs: CHECKS,
    answer({ oid }) {
      const { parent, checks } = data.commits[String(oid)] ?? {};
      const nodes = checks?.map((ended, index) => ({
        ...{ __typename: "CheckRun", name: `check ${index}` },
        status: ended === "IN_PROGRESS" ? ended : "COMPLETED",
        conclusion: ended === "IN_PROGRESS" ? null : ended,
        ...{ startedAt: null, detailsUrl: null },
        checkSuite: { workflowRun: null },
      }));
      const pageInfo = { hasNextPage: false, endCursor: null };
      const object = {
        parents: { nodes: parent ? [{ oid: parent }] : [] },
        statusCheckRollup: nodes ? { contexts: { nodes, pageInfo } } : null,
      };
      return { repository: { object } };
    },
  },
  RevertPull: {
    needs: ["pull_requests", "contents"],
    answer() {
      const number = data.revert.makes;
      if (number === undefined) return undefined;
      data.revert.made++;
      const made = { number, headRefOid: String(number).repeat(40) };
      return { revertPullRequest: { revertPullRequest: made } };
    },
  },
  ListIssues: {
    needs: ["issues"],
    answer({ states, labels, limit }) {
      const found = data.issues.filter(
        (issue) =>
          (!Array.isArray(states) || states.includes(issue.state)) &&
          (!Array.isArray(labels) ||
            issue.labels.nodes.some(({ name }) => labels.includes(name))),
      );
      return { repository: { issues: take(found, limit) } };
    },
  },
  GetIssue: {
    needs: ["issues"],
    answer({ number }) {
      const issue = data.issues.find((each) => each.number === number);
      if (!issue) return undefined;
      const comments = {
        totalCount: issue.comments.length,
        nodes: issue.comments.slice(-20),
      };
      return { repository: { issue: { ...issue, comments } } };
    },
  },
  Summary: {
    needs: CHECKS,
    answer: ({ mine, toReview }) => ({
      repository: { id: "R_1" },
      mine: take(searchPrs(String(mine)), 20),
      toReview: take(searchPrs(String(toReview)), 20),
    }),
  },
  ...LOOK_QUERIES,
};

function answerQuery(body: unknown, granted: Permissions): Response {
  const { query, variables } = querySchema.parse(body);
  const fail = (type: string) =>
    json({ data: null, errors: [{ type, message: "SECRET-DETAIL" }] });
  const found = QUERIES[query.match(/(?:query|mutation) (\w+)/)?.[1] ?? ""];
  if (!found) throw new Error("The fake doesn't know that query.");
  // A revert names its pull request by GitHub's own ID, and no repo.
  const isElsewhere = `${variables.owner}/${variables.name}` !== data.REPO;
  if ("owner" in variables && isElsewhere) return fail("NOT_FOUND");
  if (found.needs.some((name) => !granted[name])) return fail("FORBIDDEN");
  const answer = found.answer(variables);
  return answer ? json({ data: answer }) : fail("NOT_FOUND");
}

function answerRest(
  request: Request,
  granted: Permissions,
  made: Change[],
): Response | Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  const limit = Number(searchParams.get("per_page"));
  const pageNumber = Number(searchParams.get("page") ?? 1);
  const answers = (needs: string, answer: () => Response) =>
    granted[needs]
      ? answer()
      : json({ message: "SECRET-DETAIL" }, 403, {
          "x-accepted-github-permissions": `${needs}=read`,
        });

  if (pathname === "/installation/repositories") {
    const from = (pageNumber - 1) * limit;
    const repositories = data.installedRepos.slice(from, from + limit);
    return json({ total_count: data.installedRepos.length, repositories });
  }
  if (pathname === "/search/code") {
    return answers("contents", () => {
      const q = searchParams.get("q") ?? "";
      if (q.includes("repo:") && !q.includes(`repo:${data.REPO}`)) {
        return json({ message: "SECRET-DETAIL" }, 422);
      }
      if (q.startsWith("slow down")) {
        const reset = {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": "0",
        };
        return json({ message: "SECRET-DETAIL" }, 403, reset);
      }
      const item = {
        path: "src/a.ts",
        html_url: `https://github.com/${data.REPO}/blob/main/src/a.ts`,
        repository: { full_name: data.REPO },
        // The query comes back, so tests can see what was asked.
        text_matches: [q, "z".repeat(400), "third", "fourth"].map(
          (fragment) => ({ fragment }),
        ),
      };
      const items = [item, item].slice(0, limit);
      return json({ total_count: 2, incomplete_results: false, items });
    });
  }

  if (pathname.startsWith(`/repos/${EMPTY_REPO}/commits`)) {
    return json({ message: "SECRET-DETAIL" }, 409);
  }
  if (pathname === `/repos/${data.PUBLIC_REPO}/releases`) {
    return json(data.releases.slice(0, limit));
  }
  const root = `/repos/${data.REPO}`;
  if (pathname === root) return json(data.repo);
  if (!pathname.startsWith(`${root}/`)) return notFound();
  const rest = pathname.slice(root.length + 1);
  if (request.method !== "GET") {
    return answerChange(request, rest, granted, made);
  }

  if (rest === "actions/runs") {
    return answers("actions", () => {
      const branch = searchParams.get("branch");
      const status = searchParams.get("status");
      const commit = searchParams.get("head_sha");
      const found = data.runs.filter(
        (run) =>
          (!branch || run.head_branch === branch) &&
          (!commit || run.head_sha === commit) &&
          (!status || run.status === status || run.conclusion === status),
      );
      // A commit that has checks got them from a workflow run, unless a test says otherwise.
      const { checks = [], hasNoRun } = data.commits[commit ?? ""] ?? {};
      const [, passed] = data.runs;
      const isMade = found.length === 0 && checks.length > 0 && !hasNoRun;
      const all = isMade && passed ? [{ ...passed, head_sha: commit }] : found;
      const workflow_runs = all.slice(0, limit);
      return json({ total_count: all.length, workflow_runs });
    });
  }
  if (rest === "releases") {
    const drafts = granted.contents === "write" ? [data.draftRelease] : [];
    return answers("contents", () =>
      json([...drafts, ...data.releases].slice(0, limit)),
    );
  }
  const isDiff = request.headers.get("accept")?.endsWith(".diff");
  if (isDiff && (rest === "pulls/3" || rest === "pulls/4")) {
    return answers(
      "pull_requests",
      () => new Response(rest === "pulls/3" ? data.PATCH : data.LONG_PATCH),
    );
  }
  if (isDiff && rest === "pulls/2") {
    return json({ message: "SECRET-DETAIL" }, 406);
  }
  if (rest === "pulls/3/files") {
    return answers("pull_requests", () =>
      json(data.files.slice((pageNumber - 1) * limit, pageNumber * limit)),
    );
  }
  return (
    answerLook(request, rest, granted, LOOKS_AROUND) ??
    answerLook(request, rest, granted) ??
    notFound()
  );
}

export function startFakeGithub() {
  const apps = new Map<number, App>();
  const tokens = new Map<string, { app: App; limits?: TokenLimits }>();
  /** The newest release of the CLI. */
  let cliRelease: CliRelease | undefined;
  /** How many of the next requests to fail. */
  let failures = 0;
  /** The path of every request. */
  const asked: string[] = [];
  /** What each token may do. */
  const given: Permissions[] = [];
  const repos = new KeptRepos();
  /** The repos of each token that isn't for all of them. */
  const givenFor: string[][] = [];
  /** The same for those that have the repo's ID. */
  const givenTo: number[][] = [];
  /** Whether to fail the next change, after it was sent. */
  let failsChange = false;
  /** Every change that was made in the repo. */
  const made: Change[] = [];

  function register(fields: Pick<App, "permissions" | "setupUrl">) {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
    });
    const id = 1000 + apps.size;
    const app: App = {
      ...fields,
      id,
      slug: `app-${id}`,
      publicKey,
      isPublic: false,
      isInstalled: false,
      isSuspended: false,
    };
    apps.set(id, app);
    return { app, pem: privateKey };
  }

  /** The App whose signature a request carries. */
  function appOf(request: Request): App | undefined {
    const [, jwt = ""] =
      request.headers.get("authorization")?.split("Bearer ") ?? [];
    const [header = "", claims = "", signature = ""] = jwt.split(".");
    if (!signature) return undefined;
    const { iss, iat, exp } = JSON.parse(
      Buffer.from(claims, "base64url").toString(),
    );
    const app = apps.get(Number(iss));
    const now = Date.now() / 1000;
    if (!app || iat > now || exp < now || exp - iat > 600) return undefined;
    const isSigned = verify(
      "sha256",
      Buffer.from(`${header}.${claims}`),
      createPublicKey(app.publicKey),
      Buffer.from(signature, "base64url"),
    );
    return isSigned ? app : undefined;
  }

  const toInstallation = (app: App) => ({
    permissions: app.permissions,
    id: app.id * 10,
    app_slug: app.slug,
    account: OWNER,
    html_url: `https://github.com/settings/installations/${app.id * 10}`,
    suspended_at: app.isSuspended ? "2026-01-01T00:00:00Z" : null,
  });

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      asked.push(pathname);
      if (pathname.startsWith("/log-storage/")) return answerLog(request);

      const slug = pathname.match(/^\/apps\/([\w-]+)$/)?.[1];
      if (slug) {
        if (failures > 0) {
          failures--;
          // Too many requests from this address, without the headers that say so.
          return json({ message: "SECRET-DETAIL" }, 403);
        }
        const app = [...apps.values()].find((each) => each.slug === slug);
        return app?.isPublic ? json({ slug }) : notFound();
      }

      if (pathname === `${CLI_REPO}/installation`) {
        const app = appOf(request);
        if (!app) return json({ message: "SECRET-DETAIL" }, 401);
        return app.isInstalled ? json(toInstallation(app)) : notFound();
      }

      if (pathname === "/app" || pathname.startsWith("/app/")) {
        const app = appOf(request);
        if (!app) return json({ message: "SECRET-DETAIL" }, 401);
        if (pathname === "/app") return json({ slug: app.slug, owner: OWNER });
        if (pathname === "/app/installations") {
          // A stranger's comes first, as it could if the App were public.
          const stranger = {
            ...toInstallation(app),
            id: 1,
            account: { id: 2, login: "stranger" },
          };
          return json([
            stranger,
            ...(app.isInstalled ? [toInstallation(app)] : []),
          ]);
        }
        const own = `/app/installations/${app.id * 10}`;
        if (!app.isInstalled) return notFound();
        if (pathname === own) return json(toInstallation(app));
        const isToken =
          request.method === "POST" && pathname === `${own}/access_tokens`;
        if (!isToken) return notFound();
        if (app.isSuspended) return json({ message: "SECRET-DETAIL" }, 403);
        const text = await request.text();
        const limits = text ? limitsSchema.parse(JSON.parse(text)) : undefined;
        const wanted = limits?.permissions ?? app.permissions;
        const isMore = Object.entries(wanted).some(([name, level]) => {
          const has = app.permissions[name];
          return !has || (level === "write" && has === "read");
        });
        const isElsewhere = limits?.repositories?.some(
          (name) =>
            !CLI_REPO.endsWith(`/${name}`) &&
            !data.installedRepos.some((each) => each.name === name),
        );
        const isGone = limits?.repository_ids?.some((id) => !repos.has(id));
        if (isMore || isElsewhere || isGone) {
          return json({ message: "SECRET-DETAIL" }, 422);
        }
        const token = `ghs_${randomBytes(20).toString("hex")}`;
        tokens.set(token, { app, ...(limits && { limits }) });
        given.push(wanted);
        if (limits?.repositories) givenFor.push(limits.repositories);
        if (limits?.repository_ids) givenTo.push(limits.repository_ids);
        return json({ token, permissions: wanted }, 201);
      }

      const token = request.headers.get("authorization")?.split("Bearer ")[1];
      const { app, limits } = tokens.get(token ?? "") ?? {};
      if (!app) return json({ message: "SECRET-DETAIL" }, 401);
      if (failures > 0) {
        failures--;
        return new Response("Unicorn!", { status: 502 });
      }
      const isChange = request.method !== "GET" && pathname !== "/graphql";
      if (isChange && failsChange) {
        failsChange = false;
        return new Response("Unicorn!", { status: 502 });
      }
      if (
        limits?.repositories &&
        !limits.repositories.includes(data.repo.name)
      ) {
        // The app never needs more than this to hand out the CLI.
        const isLeast =
          JSON.stringify(limits) ===
          '{"repositories":["agent-tools"],"permissions":{"contents":"read"}}';
        if (!isLeast || !cliRelease) return notFound();
        const { tag, files } = cliRelease;
        if (pathname === `${CLI_REPO}/releases/latest`) {
          const assets = files.map(({ name, digest }, id) => ({
            id,
            name,
            digest,
          }));
          return json({ tag_name: tag, assets });
        }
        const id = pathname.match(/\/releases\/assets\/(\d+)$/)?.[1];
        const file = id && files[Number(id)];
        const wantsFile =
          request.headers.get("accept") === "application/octet-stream";
        return file && wantsFile
          ? new Response(null, {
              status: 302,
              headers: { location: file.sign() },
            })
          : notFound();
      }
      const granted = limits?.permissions ?? app.permissions;
      const kept = await repos.answer(request, granted, limits?.repository_ids);
      if (kept) return kept;
      return pathname === "/graphql"
        ? answerQuery(await request.json(), granted)
        : answerRest(request, granted, made);
    },
  });

  return {
    url: server.url.origin,
    asked,
    given,
    givenFor,
    givenTo,
    made,
    /** Those that keep their files. */
    repos,
    goDown(requests: number) {
      failures = requests;
    },
    failChange() {
      failsChange = true;
    },
    /** Publishes a release of the CLI. */
    publishCli(release: CliRelease | undefined) {
      cliRelease = release;
    },
    /** An App made by hand on GitHub's website. */
    register,
    /** Picks the repos and presses "Install". Returns where GitHub goes next, if the App says so. */
    install(address: URL): URL | undefined {
      const slug = address.pathname.match(
        /^\/apps\/([\w-]+)\/installations\/new$/,
      )?.[1];
      const app = [...apps.values()].find((each) => each.slug === slug);
      if (address.origin !== "https://github.com" || !app) {
        throw new Error(`Can't install at ${address}.`);
      }
      app.isInstalled = true;
      if (!app.setupUrl) return undefined;
      const next = new URL(app.setupUrl);
      next.searchParams.set("installation_id", String(app.id * 10));
      next.searchParams.set("setup_action", "install");
      const state = address.searchParams.get("state");
      if (state) next.searchParams.set("state", state);
      return next;
    },
    stop: () => server.stop(true),
  };
}
