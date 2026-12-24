/**
 * Stands in for Vercel: importing this answers api.vercel.com from memory.
 * Its answers have the shape of Vercel's OpenAPI description, extras included.
 */
export const FAKE_VERCEL_TOKEN = "vcp_fake-vercel-token";
export const FAKE_VERCEL_TEAM = "example";
/** Vercel sends these along with a project. No tool may pass them on. */
export const FAKE_ENV_VALUE = "a-secret-environment-value";

const DAY = 24 * 60 * 60 * 1000;
const NEWEST = Date.parse("2026-06-30T00:00:00.000Z");

const production = {
  id: "dpl_site1",
  readyState: "READY",
  url: "site-1.vercel.app",
  alias: ["www.example.com", "site.vercel.app"],
  createdAt: NEWEST,
  env: ["API_SECRET"],
};

const project = (name: string, index: number) => ({
  id: `prj_${name}`,
  accountId: "team_1",
  name,
  framework: name === "site" ? "nextjs" : null,
  nodeVersion: "24.x",
  updatedAt: NEWEST - index * DAY,
  env: [{ key: "API_SECRET", type: "encrypted", value: FAKE_ENV_VALUE }],
  ...(name === "site" && {
    link: {
      type: "github",
      org: "example",
      repo: "site",
      productionBranch: "main",
      deployHooks: [{ url: `https://hooks.example/${FAKE_ENV_VALUE}` }],
    },
    targets: { production, preview: null },
  }),
});

/** `site` comes last, so finding it takes a second page of 100. */
const projects = [
  ...Array.from({ length: 120 }, (_, index) => `app-${index}`),
  "site",
].map(project);

const states = ["READY", "ERROR", "INITIALIZING", "BLOCKED", "NEW_STATE"];
const deployments = states.map((readyState, index) => ({
  uid: `dpl_site${index + 1}`,
  id: `dpl_site${index + 1}`,
  name: "site",
  projectId: "prj_site",
  url: `site-${index + 1}.vercel.app`,
  readyState,
  target: index === 0 ? "production" : null,
  meta: {
    githubCommitSha: `sha${index + 1}`,
    githubCommitMessage: "Fix the header",
    githubCommitRef: "main",
    githubDeployment: "1",
  },
  creator: { uid: "u1", username: "ada", email: "ada@example.com" },
  createdAt: NEWEST - index * DAY,
}));

const detailsOf = ({
  uid: _,
  ...deployment
}: (typeof deployments)[number]) => ({
  ...deployment,
  readySubstate: "PROMOTED",
  alias: ["www.example.com"],
  gitSource: { type: "github", sha: "sha-from-git", ref: "main" },
  buildingAt: NEWEST + 1000,
  ready: NEWEST + 60_000,
  inspectorUrl: "https://vercel.com/example/site/1",
  env: ["API_SECRET"],
  build: { env: ["API_SECRET"] },
});

const events = [
  { type: "command", created: NEWEST, payload: { text: "bun run build" } },
  { type: "stderr", created: NEWEST + 1, text: "Type error: no such page" },
  { type: "exit", date: NEWEST + 2, created: NEWEST + 2 },
];

const teamDomains = ["example.com", "example.org"].map((name, index) => ({
  name,
  verified: index === 0,
  serviceType: "zeit.world",
  createdAt: NEWEST - index * DAY,
  expiresAt: null,
}));

const projectDomains = [
  {
    name: "www.example.com",
    apexName: "example.com",
    projectId: "prj_site",
    verified: true,
    redirect: null,
    gitBranch: null,
    updatedAt: NEWEST,
  },
];

class Refusal extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const findIn = <Item>(
  what: string,
  items: Item[],
  matches: (item: Item) => boolean,
): Item => {
  const item = items.find(matches);
  if (!item) throw new Refusal(404, `${what} not found.`);
  return item;
};

/** One page. The cursor is the position of the next item. */
function page(key: string, items: unknown[], query: URLSearchParams) {
  const start = Number(query.get(key === "projects" ? "from" : "until") ?? 0);
  const end = start + Number(query.get("limit") ?? 20);
  const next = end < items.length ? end : null;
  const pagination = {
    count: Math.min(end, items.length) - start,
    next: next !== null && key === "projects" ? String(next) : next,
  };
  return { [key]: items.slice(start, end), pagination };
}

const findProject = (ref = "") =>
  findIn("Project", projects, ({ id, name }) => id === ref || name === ref);

const findDeployment = (ref = "") =>
  findIn("Deployment", deployments, ({ id, url }) => id === ref || url === ref);

function filterDeployments(query: URLSearchParams) {
  const project = query.get("projectId");
  const states = query.get("state")?.split(",");
  const target = query.get("target");
  return deployments.filter(
    (each) =>
      (!project || findProject(project).id === each.projectId) &&
      (!states || states.includes(each.readyState)) &&
      (!target || each.target === target),
  );
}

type Answer = (query: URLSearchParams, ...parts: string[]) => unknown;

const ROUTES: [RegExp, Answer][] = [
  [/^\/v10\/projects$/, (query) => page("projects", projects, query)],
  [/^\/v9\/projects\/([^/]+)$/, (_query, ref) => findProject(ref)],
  [
    /^\/v9\/projects\/([^/]+)\/domains$/,
    (query, ref) => {
      const { id } = findProject(ref);
      const attached = projectDomains.filter((each) => each.projectId === id);
      return page("domains", attached, query);
    },
  ],
  [
    /^\/v9\/projects\/([^/]+)\/domains\/([^/]+)$/,
    (_query, _ref, name) =>
      findIn("Domain", projectDomains, (each) => each.name === name),
  ],
  [
    /^\/v7\/deployments$/,
    (query) => page("deployments", filterDeployments(query), query),
  ],
  [
    /^\/v13\/deployments\/([^/]+)$/,
    (_query, ref) => detailsOf(findDeployment(ref)),
  ],
  [
    /^\/v3\/deployments\/([^/]+)\/events$/,
    (query, ref) => {
      findDeployment(ref);
      return events.slice(0, Number(query.get("limit")));
    },
  ],
  [/^\/v5\/domains$/, (query) => page("domains", teamDomains, query)],
  [
    /^\/v6\/domains\/([^/]+)\/config$/,
    () => ({
      configuredBy: "CNAME",
      misconfigured: false,
      acceptedChallenges: ["http-01"],
      recommendedCNAME: [{ rank: 1, value: "cname.vercel-dns.com" }],
    }),
  ],
];

const refuse = (status: number, message: string) =>
  Response.json({ error: { code: "refused", message } }, { status });

const realFetch = globalThis.fetch;

async function fakeFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  const { host, pathname, searchParams } = new URL(request.url);
  if (host !== "api.vercel.com") return realFetch(input, init);
  const authorization = request.headers.get("authorization");
  if (authorization !== `Bearer ${FAKE_VERCEL_TOKEN}`) {
    return refuse(403, "Not authorized");
  }
  if (searchParams.get("slug") !== FAKE_VERCEL_TEAM) {
    return refuse(403, "Not authorized");
  }
  if (request.method !== "GET") return refuse(405, "The fake only reads.");
  for (const [route, answer] of ROUTES) {
    const parts = pathname.match(route)?.slice(1).map(decodeURIComponent);
    if (!parts) continue;
    try {
      return Response.json(answer(searchParams, ...parts));
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return refuse(error.status, error.message);
    }
  }
  return refuse(404, `The fake has no ${pathname}.`);
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);
