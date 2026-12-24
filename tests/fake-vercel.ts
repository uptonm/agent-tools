import { answerChange } from "./fake-vercel-changes.ts";
import {
  deployments,
  envOf,
  events,
  FAKE_INSTALLATION,
  FAKE_VERCEL_TEAM,
  findDeployment,
  findIn,
  findProject,
  makerOf,
  page,
  projectDomains,
  projects,
  Refusal,
  teamDomains,
  teams,
} from "./fake-vercel-data.ts";

export {
  FAKE_ENV_VALUE,
  FAKE_INSTALLATION,
  FAKE_VERCEL_TEAM,
} from "./fake-vercel-data.ts";

/**
 * Stands in for Vercel: importing this answers api.vercel.com from memory.
 * Its answers have the shape of Vercel's OpenAPI description, extras included.
 * Its refusals of an unknown client ID and of a wrong token are what Vercel
 * really sends. The others are the ones in Vercel's docs:
 * https://vercel.com/docs/integrations/create-integration/short-lived-access-tokens
 */
export const FAKE_VERCEL_TOKEN = "vcp_fake-vercel-token";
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
const EVERYBODYS = "global-project-env-vars";
const ALL_SCOPES =
  "read-write:deployment read-write:project read-write:project-env-vars read-write:domain read:team";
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
/** Has the permission for everybody's variables, and not only for its own. */
export const FOR_ALL_VARIABLES = "icfg_fakeInstallation0000008";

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
    {
      teamId: "team_1",
      scope:
        "read:deployment read-write:project read:project-env-vars read:team",
    },
  ],
  [WITHOUT_TEAM, { teamId: null, scope: ALL_SCOPES }],
  [
    WITHOUT_TEAM_NAME,
    { teamId: "team_1", scope: ALL_SCOPES.replace(" read:team", "") },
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
  [
    FOR_ALL_VARIABLES,
    {
      teamId: "team_1",
      scope: ALL_SCOPES.replace("project-env-vars", EVERYBODYS),
    },
  ],
]);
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
  [/^\/v10\/projects\/([^/]+)\/env$/, (_query, ref) => envOf(ref)],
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
  [/^\/v13\/deployments\/([^/]+)$/, (_query, ref) => findDeployment(ref)],
  [
    /^\/v3\/deployments\/([^/]+)\/events$/,
    (query, ref) => {
      findDeployment(ref);
      const isBackward = query.get("direction") === "backward";
      const ordered = isBackward ? events.toReversed() : events;
      return ordered.slice(0, Number(query.get("limit")));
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

const refuse = (status: number, message: string, code = "refused") =>
  Response.json({ error: { code, message } }, { status });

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

/** Whether this token may ask that of the team in the address, or change it. */
function isAllowed(
  token: string,
  { pathname, searchParams }: URL,
  isChange: boolean,
): boolean {
  const slug = searchParams.get("slug");
  const teamId = searchParams.get("teamId");
  if (token === FAKE_VERCEL_TOKEN) return slug === FAKE_VERCEL_TEAM;
  const [start, id = ""] = token.split("/");
  const installation = installations.get(id);
  if (start !== FAKE_HOUR_TOKEN || !installation) return false;
  if (slug !== null || teamId !== installation.teamId) return false;
  // "/v10/projects/site/domains" is about a project. Only variables have a scope of their own.
  const [, , what = "", , part, variable] = pathname.split("/");
  const isForAll = installation.scope.includes(EVERYBODYS);
  // "Create and manage integration-owned project environment variables."
  if (part === "env" && variable && !isForAll && makerOf(variable) !== id) {
    return false;
  }
  const scope = part === "env" ? "project-env-vars" : what.replace(/s$/, "");
  return installation.scope
    .replace(EVERYBODYS, "project-env-vars")
    .split(" ")
    .some(
      (each) =>
        each === `read-write:${scope}` ||
        (!isChange && each === `read:${scope}`),
    );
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
  const isChange = request.method !== "GET";
  if (!isAllowed(token ?? "", url, isChange)) {
    return refuse(403, "Not authorized", "forbidden");
  }
  try {
    if (isChange) return await answerChange(request);
    for (const [route, answer] of ROUTES) {
      const parts = pathname.match(route)?.slice(1).map(decodeURIComponent);
      if (parts) return Response.json(answer(searchParams, ...parts));
    }
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return refuse(error.status, error.message, error.code);
  }
  return refuse(404, `The fake has no ${pathname}.`);
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);
