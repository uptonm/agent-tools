/**
 * Stands in for Vercel: importing this answers api.vercel.com from memory.
 * Its answers have the shape of Vercel's OpenAPI description, extras included.
 * Its refusals of an unknown client ID and of a wrong token are what Vercel
 * really sends. The others are the ones in Vercel's docs:
 * https://vercel.com/docs/integrations/create-integration/short-lived-access-tokens
 */
export const FAKE_VERCEL_TOKEN = "vcp_fake-vercel-token";
export const FAKE_VERCEL_TEAM = "example";
/** This server's integration there, and the team it's for. */
export const FAKE_VERCEL_APP = {
  slug: "agent-tools",
  team: FAKE_VERCEL_TEAM,
  clientId: "oac_fakeVercelClient00000001",
  clientSecret: "fake-vercel-client-secret",
};
/** How each token of an installation starts. None may ever be kept. */
export const FAKE_HOUR_TOKEN = "fake-vercel-hour-token";

/** As the integration asks for them: more than reading, except for the team. */
const ALL_SCOPES =
  "read-write:deployment read-write:project read-write:domain read:team";
export const FAKE_INSTALLATION = "icfg_fakeInstallation0000001";
/** The integration's owner forgot one permission. */
export const WITHOUT_DOMAINS = "icfg_fakeInstallation0000002";
/** On an account without a team. */
export const WITHOUT_TEAM = "icfg_fakeInstallation0000003";
/** The owner forgot the one permission that only the team's name needs. */
export const WITHOUT_TEAM_NAME = "icfg_fakeInstallation0000005";
/** Has every permission, but Vercel writes them in a way that nobody expects. */
export const OTHER_WORDS = "icfg_fakeInstallation0000006";
/** Was there when the user connected, and isn't any more. */
export const REMOVED_INSTALLATION = "icfg_fakeInstallation0000004";
/** On a team that isn't this server's. */
export const ON_ANOTHER_TEAM = "icfg_fakeInstallation0000007";

interface Installation {
  teamId: string | null;
  scope: string;
  /** What the token's answer says instead of `scope`. */
  told?: string;
  /** Vercel gives out no new token for it. */
  isRemoved?: boolean;
}

const installations = new Map<string, Installation>([
  [FAKE_INSTALLATION, { teamId: "team_1", scope: ALL_SCOPES }],
  [
    WITHOUT_DOMAINS,
    { teamId: "team_1", scope: "read:deployment read-write:project read:team" },
  ],
  [WITHOUT_TEAM, { teamId: null, scope: ALL_SCOPES }],
  [
    WITHOUT_TEAM_NAME,
    { teamId: "team_1", scope: "read:deployment read:project read:domain" },
  ],
  [
    OTHER_WORDS,
    { teamId: "team_1", scope: ALL_SCOPES, told: "projects.read teams.read" },
  ],
  [
    REMOVED_INSTALLATION,
    { teamId: "team_1", scope: ALL_SCOPES, isRemoved: true },
  ],
  [ON_ANOTHER_TEAM, { teamId: "team_2", scope: ALL_SCOPES }],
]);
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

const teams = [
  { id: "team_1", slug: FAKE_VERCEL_TEAM, name: "Example" },
  { id: "team_2", slug: "somebody-else", name: "Example" },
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
  [
    /^\/v2\/teams\/([^/]+)$/,
    (_query, ref) => findIn("Team", teams, ({ id }) => id === ref),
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

const refuse = (status: number, message: string) => {
  const code = status === 403 ? "forbidden" : "refused";
  return Response.json({ error: { code, message } }, { status });
};

/** Where Vercel wants the browser to go on to. */
export const VERCEL_NEXT = "https://vercel.com/example/~/integrations?done=1";

/**
 * The user installs the integration on Vercel's page. Returns what Vercel then
 * sends back: without a state, as in the docs of its marketplace. The code says
 * what it's for, because the page is opened in another process than the one
 * that takes the code.
 */
export function installVercel(
  page: URL,
  installationId: string = FAKE_INSTALLATION,
): Record<string, string> {
  const { slug, team } = FAKE_VERCEL_APP;
  const install = `https://vercel.com/${team}/~/integrations/${slug}`;
  if (page.origin + page.pathname !== install) {
    throw new Error("Vercel has no such page.");
  }
  const code = { installationId, nonce: crypto.randomUUID() };
  return {
    code: btoa(JSON.stringify(code)),
    // Anyone can write these into an address, so the app must not go by them.
    configurationId: "icfg_madeUp",
    teamId: "team_madeUp",
    next: VERCEL_NEXT,
    source: "marketplace",
  };
}

/** The same, if Vercel does pass on the state that the page was opened with. */
export const installVercelWithState = (page: URL): Record<string, string> => ({
  ...installVercel(page),
  state: page.searchParams.get("state") ?? "",
});

const usedCodes = new Set<string>();
let tokensGiven = 0;
/** How many tokens this process gave out. */
export const countTokens = () => tokensGiven;

const tokenFor = (installationId: string, teamId: string | null) => ({
  access_token: `${FAKE_HOUR_TOKEN}/${installationId}/${++tokensGiven}`,
  token_type: "Bearer",
  expires_in: 3600,
  installation_id: installationId,
  user_id: "u1",
  team_id: teamId,
});

/** Trades a sign-in's code. Its refusals have another form than those below. */
function takeCode(form: URLSearchParams): Response {
  const { clientId, clientSecret } = FAKE_VERCEL_APP;
  const no = (code: string, message: string) =>
    Response.json({ error: { code, message } }, { status: 400 });
  if (form.get("client_id") !== clientId) {
    return no("invalid_client", "Invalid client_id");
  }
  if (form.get("client_secret") !== clientSecret) {
    return no("invalid_client", "Invalid client_secret");
  }
  const code = form.get("code") ?? "";
  const address = form.get("redirect_uri") ?? "";
  try {
    const { installationId } = JSON.parse(atob(code));
    if (
      usedCodes.has(code) ||
      !address.endsWith("/connectors/vercel/callback")
    ) {
      return no("invalid_grant", "Invalid code");
    }
    usedCodes.add(code);
    const { teamId = "team_1" } = installations.get(installationId) ?? {};
    return Response.json(tokenFor(installationId, teamId));
  } catch {
    return no("invalid_grant", "Invalid code");
  }
}

/** A new token for an installation, for whoever has the integration's ID and secret. */
function giveToken(form: URLSearchParams): Response {
  const { clientId, clientSecret } = FAKE_VERCEL_APP;
  const no = (error: string, error_description: string) =>
    Response.json({ error, error_description }, { status: 400 });
  if (form.get("client_id") !== clientId) {
    return no(
      "unauthorized_client",
      "This client cannot use the requested token flow.",
    );
  }
  if (form.get("client_secret") !== clientSecret) {
    return no("invalid_client", "Invalid client credentials");
  }
  const id = form.get("installation_id") ?? "";
  const installation = installations.get(id);
  if (!installation || installation.isRemoved) {
    return no("invalid_grant", "Invalid installation authorization.");
  }
  const { teamId, scope, told = scope } = installation;
  return Response.json({ ...tokenFor(id, teamId), scope: told });
}

/** Whether this token may ask that of the team in the address. */
function isAllowed(token: string, { pathname, searchParams }: URL): boolean {
  const slug = searchParams.get("slug");
  const teamId = searchParams.get("teamId");
  if (token === FAKE_VERCEL_TOKEN) return slug === FAKE_VERCEL_TEAM;
  const [start, id = ""] = token.split("/");
  const installation = installations.get(id);
  if (start !== FAKE_HOUR_TOKEN || !installation) return false;
  if (slug !== null || teamId !== installation.teamId) return false;
  // "/v10/projects/site/domains" is about a project.
  const [, , what = ""] = pathname.split("/");
  const scope = what.replace(/s$/, "");
  return installation.scope
    .split(" ")
    .some((each) => each === `read:${scope}` || each === `read-write:${scope}`);
}

const realFetch = globalThis.fetch;

async function fakeFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const { host, pathname, searchParams } = url;
  if (host !== "api.vercel.com") return realFetch(input, init);
  if (pathname === "/v2/oauth/access_token" && request.method === "POST") {
    const form = new URLSearchParams(await request.text());
    return form.get("grant_type") === "client_credentials"
      ? giveToken(form)
      : takeCode(form);
  }
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!isAllowed(token ?? "", url)) return refuse(403, "Not authorized");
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
