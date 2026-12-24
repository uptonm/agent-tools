/** What the fake Vercel knows. Its shape is that of Vercel's OpenAPI description, extras included. */

/** The team that this server's integration is for. */
export const FAKE_VERCEL_TEAM = "example";
/** This server's integration, on that team. */
export const FAKE_INSTALLATION = "icfg_fakeInstallation0000001";
/** Vercel sends these along with a project. No tool may pass them on. */
export const FAKE_ENV_VALUE = "a-secret-environment-value";

export const DAY = 24 * 60 * 60 * 1000;
export const NEWEST = Date.parse("2026-06-30T00:00:00.000Z");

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
export const projects = [
  ...Array.from({ length: 120 }, (_, index) => `app-${index}`),
  "site",
].map(project);

const states = ["READY", "ERROR", "INITIALIZING", "BLOCKED", "NEW_STATE"];
export const deployments = states.map((readyState, index) => ({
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
  ...(deployment.readyState === "ERROR" && {
    errorCode: "BUILD_FAILED",
    errorMessage: 'Command "bun run build" exited with 1',
    errorStep: "buildStep",
  }),
  alias: ["www.example.com"],
  gitSource: { type: "github", sha: "sha-from-git", ref: "main" },
  buildingAt: NEWEST + 1000,
  ready: NEWEST + 60_000,
  inspectorUrl: "https://vercel.com/example/site/1",
  env: ["API_SECRET"],
  build: { env: ["API_SECRET"] },
});

export const events = [
  { type: "command", created: NEWEST, payload: { text: "bun run build" } },
  { type: "stderr", created: NEWEST + 1, text: "Type error: no such page" },
  { type: "exit", date: NEWEST + 2, created: NEWEST + 2 },
];

export const teamDomains = ["example.com", "example.org"].map(
  (name, index) => ({
    name,
    verified: index === 0,
    serviceType: "zeit.world",
    createdAt: NEWEST - index * DAY,
    expiresAt: null,
  }),
);

const projectDomain = (projectId: string, name: string, more = {}) => ({
  name,
  apexName: "example.com",
  projectId,
  ...{ verified: true, redirect: null, gitBranch: null },
  updatedAt: NEWEST,
  ...more,
});
export const projectDomains = [
  projectDomain("prj_site", "www.example.com"),
  projectDomain("prj_shop", "shop.example.com"),
  projectDomain("prj_shop", "old.example.com", {
    redirect: "shop.example.com",
  }),
  projectDomain("prj_shop", "beta.example.com", { gitBranch: "beta" }),
  projectDomain("prj_shop", "new.example.com", { verified: false }),
  projectDomain("prj_shop", "wrong.example.com", { verified: false }),
  projectDomain("prj_agent-tools", "Tools.example.com"),
];

/** For the tools that change something. They aren't in the lists above, so those stay as short as they are. */
const deploymentOf = (project: string, name: string, more = {}) => ({
  id: `dpl_${name}`,
  name: project,
  projectId: `prj_${project}`,
  url: `${name}.vercel.app`,
  readyState: "READY",
  target: "production" as string | null,
  meta: {
    githubCommitSha: `sha-${name}`,
    githubCommitMessage: `Change ${name}\n\nWith a reason.`,
    githubCommitRef: "main",
  },
  createdAt: NEWEST,
  env: ["API_SECRET"],
  ...more,
});
const unlistedDeployments = [
  deploymentOf("shop", "live"),
  deploymentOf("shop", "before", { createdAt: NEWEST - DAY }),
  deploymentOf("shop", "preview", { target: null }),
  deploymentOf("shop", "staging", { target: "staging" }),
  deploymentOf("shop", "team", {
    target: null,
    customEnvironment: { id: "env_team", slug: "qa", type: "preview" },
  }),
  deploymentOf("shop", "broken", { readyState: "ERROR" }),
  deploymentOf("shop", "building", { readyState: "BUILDING", target: null }),
  // Made with the CLI, so it has no commit.
  deploymentOf("manual", "manual", { meta: {} }),
  deploymentOf("agent-tools", "own"),
];

const unlistedProject = (name: string, more = {}) => ({
  ...project(name, 0),
  framework: "nextjs",
  buildCommand: "bun run build",
  ...{ installCommand: null, outputDirectory: null, rootDirectory: null },
  ...more,
});
const liveAt = (id: string, alias: string[]) => ({
  production: {
    ...unlistedDeployments.find((each) => each.id === id),
    alias,
  },
});
const unlistedProjects = [
  unlistedProject("shop", {
    link: { type: "github", org: "example", repo: "shop" },
    targets: liveAt("dpl_live", ["shop.example.com"]),
  }),
  /** Nothing goes live there by itself. */
  unlistedProject("manual", {
    ...{ autoAssignCustomDomains: false, paused: false },
    targets: liveAt("dpl_manual", ["manual.vercel.app"]),
  }),
  unlistedProject("closed", { paused: true }),
  unlistedProject("agent-tools", { targets: liveAt("dpl_own", []) }),
];

const variable = (
  id: string,
  key: string,
  more: { configurationId?: string; [key: string]: unknown } = {},
) => ({
  ...{ id, key, type: "encrypted", value: FAKE_ENV_VALUE },
  ...{ target: ["production"], createdAt: NEWEST - DAY, updatedAt: NEWEST },
  comment: FAKE_ENV_VALUE,
  ...more,
});
const shopVariables = [
  variable("env_key", "API_KEY", {
    type: "sensitive",
    target: ["production", "preview"],
    configurationId: FAKE_INSTALLATION,
  }),
  variable("env_key_beta", "API_KEY", {
    target: ["preview"],
    gitBranch: "beta",
  }),
  variable("env_db", "DATABASE_URL", { configurationId: "icfg_database" }),
  variable("env_db_other", "DATABASE_URL", {
    target: ["preview", "development"],
  }),
  // One environment can be a text by itself.
  variable("env_name", "NEXT_PUBLIC_NAME", {
    type: "plain",
    target: "preview",
  }),
  variable("env_qa", "QA_URL", {
    target: undefined,
    customEnvironmentIds: ["env_team"],
  }),
  variable("env_url", "VERCEL_URL", { type: "system" }),
];

/** The integration that made a variable, if one did. */
export const makerOf = (id: string): string | undefined =>
  shopVariables.find((each) => each.id === id)?.configurationId;

/** Vercel's docs show three forms of this answer. */
export function envOf(ref?: string) {
  const { id } = findProject(ref);
  if (id === "prj_shop") return { envs: shopVariables, pagination: {} };
  return id === "prj_manual"
    ? { envs: [], hiddenProductionEnvCount: 2 }
    : [variable("env_only", "API_SECRET")];
}

export const teams = [
  { id: "team_1", slug: FAKE_VERCEL_TEAM, name: "Example" },
  { id: "team_2", slug: "somebody-else", name: "Example" },
];

/** What the fake answers with instead. */
export class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, message: string, code = "refused") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const findIn = <Item>(
  what: string,
  items: Item[],
  matches: (item: Item) => boolean,
): Item => {
  const item = items.find(matches);
  if (!item) throw new Refusal(404, `${what} not found.`);
  return item;
};

/** One page. The cursor is the position of the next item. */
export function page(key: string, items: unknown[], query: URLSearchParams) {
  const start = Number(query.get(key === "projects" ? "from" : "until") ?? 0);
  const end = start + Number(query.get("limit") ?? 20);
  const next = end < items.length ? end : null;
  const pagination = {
    count: Math.min(end, items.length) - start,
    next: next !== null && key === "projects" ? String(next) : next,
  };
  return { [key]: items.slice(start, end), pagination };
}

export const findProject = (ref = "") =>
  findIn(
    "Project",
    [...projects, ...unlistedProjects],
    ({ id, name }) => id === ref || name === ref,
  );

export const findDeployment = (ref = "") =>
  findIn(
    "Deployment",
    [...deployments.map(detailsOf), ...unlistedDeployments],
    ({ id, url }) => id === ref || url === ref,
  );
