import {
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  verify,
} from "node:crypto";
import { z } from "zod";
import * as data from "./fake-github-data";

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
  contents: "read",
  pull_requests: "read",
  issues: "read",
  actions: "read",
  checks: "read",
  statuses: "read",
};

const OWNER = { id: 1, login: "octo" };

const manifestSchema = z.strictObject({
  name: z.string().max(34),
  url: z.url(),
  hook_attributes: z.strictObject({ url: z.url(), active: z.boolean() }),
  redirect_url: z.url(),
  setup_url: z.url(),
  public: z.boolean(),
  default_permissions: z.record(z.string(), z.enum(["read", "write"])),
});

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
};

function answerQuery(body: unknown, granted: Permissions): Response {
  const { query, variables } = querySchema.parse(body);
  const fail = (type: string) =>
    json({ data: null, errors: [{ type, message: "SECRET-DETAIL" }] });
  const found = QUERIES[query.match(/query (\w+)/)?.[1] ?? ""];
  if (!found) throw new Error("The fake doesn't know that query.");
  if (`${variables.owner}/${variables.name}` !== data.REPO) {
    return fail("NOT_FOUND");
  }
  if (found.needs.some((name) => !granted[name])) return fail("FORBIDDEN");
  const answer = found.answer(variables);
  return answer ? json({ data: answer }) : fail("NOT_FOUND");
}

function answerRest(request: Request, granted: Permissions): Response {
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

  const root = `/repos/${data.REPO}`;
  if (pathname === root) return json(data.repo);
  if (!pathname.startsWith(`${root}/`)) return notFound();
  const rest = pathname.slice(root.length + 1);

  if (rest === "actions/runs") {
    return answers("actions", () => {
      const branch = searchParams.get("branch");
      const status = searchParams.get("status");
      const found = data.runs.filter(
        (run) =>
          (!branch || run.head_branch === branch) &&
          (!status || run.status === status || run.conclusion === status),
      );
      const workflow_runs = found.slice(0, limit);
      return json({ total_count: found.length, workflow_runs });
    });
  }
  if (rest === "actions/runs/900") {
    return answers("actions", () => json(data.runs[0]));
  }
  if (rest === "actions/runs/900/jobs") {
    return answers("actions", () => json({ total_count: 1, jobs: data.jobs }));
  }
  if (rest === "releases") {
    return answers("contents", () => json(data.releases.slice(0, limit)));
  }
  if (rest === "pulls/3" || rest === "pulls/4") {
    return answers("pull_requests", () => {
      const isDiff = request.headers.get("accept")?.endsWith(".diff");
      if (!isDiff) throw new Error("Only diffs are read from here.");
      return new Response(rest === "pulls/3" ? data.PATCH : data.LONG_PATCH);
    });
  }
  if (rest === "pulls/2") return json({ message: "SECRET-DETAIL" }, 406);
  if (rest === "pulls/3/files") {
    return answers("pull_requests", () =>
      json(data.files.slice((pageNumber - 1) * limit, pageNumber * limit)),
    );
  }
  return notFound();
}

export function startFakeGithub() {
  const apps = new Map<number, App>();
  const codes = new Map<string, { app: App; pem: string }>();
  const tokens = new Map<string, App>();
  /** How many of the next requests to fail. */
  let failures = 0;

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

      const code = pathname.match(/^\/app-manifests\/(\w+)\/conversions$/)?.[1];
      if (code) {
        const created = codes.get(code);
        codes.delete(code);
        if (!created) return notFound();
        const { id, slug } = created.app;
        return json({ id, slug, pem: created.pem }, 201);
      }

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
        const token = `ghs_${randomBytes(20).toString("hex")}`;
        tokens.set(token, app);
        return json({ token, permissions: app.permissions }, 201);
      }

      const token = request.headers.get("authorization")?.split("Bearer ")[1];
      const app = tokens.get(token ?? "");
      if (!app) return json({ message: "SECRET-DETAIL" }, 401);
      if (failures > 0) {
        failures--;
        return new Response("Unicorn!", { status: 502 });
      }
      return pathname === "/graphql"
        ? answerQuery(await request.json(), app.permissions)
        : answerRest(request, app.permissions);
    },
  });

  return {
    url: server.url.origin,
    goDown(requests: number) {
      failures = requests;
    },
    /** An App made by hand on GitHub's website. */
    register,
    /** Presses "Create GitHub App" on the page the manifest opens. Returns where GitHub goes next. */
    createFromManifest(action: string, manifest: string): URL {
      const address = new URL(action);
      if (
        address.origin + address.pathname !==
        "https://github.com/settings/apps/new"
      ) {
        throw new Error(`GitHub has no form at ${action}.`);
      }
      const parsed = manifestSchema.parse(JSON.parse(manifest));
      const created = register({
        permissions: parsed.default_permissions,
        setupUrl: parsed.setup_url,
      });
      const code = randomBytes(20).toString("hex");
      codes.set(code, created);
      const next = new URL(parsed.redirect_url);
      next.searchParams.set("code", code);
      next.searchParams.set("state", address.searchParams.get("state") ?? "");
      return next;
    },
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
