import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import type { InstalledApp, ToolContext } from "@agent-tools/internal";
import { vercel } from "@agent-tools/vercel";
import {
  countTokens,
  FAKE_ENV_VALUE,
  FAKE_INSTALLATION,
  FAKE_VERCEL_APP,
  FAKE_VERCEL_TEAM,
  FAKE_VERCEL_TOKEN,
  FOR_ALL_VARIABLES,
  installVercel,
  ON_ANOTHER_TEAM,
  OTHER_WORDS,
  REMOVED_INSTALLATION,
  WITHOUT_DOMAINS,
  WITHOUT_TEAM,
  WITHOUT_TEAM_NAME,
} from "./fake-vercel";

const context = (fields: Record<string, string> = {}): ToolContext => ({
  userId: "user_owner",
  keys: {
    read: async () => ({
      token: FAKE_VERCEL_TOKEN,
      team: FAKE_VERCEL_TEAM,
      ...fields,
    }),
  },
});

/** Runs a tool, and checks what every one of them must never do. */
async function call(name: string, input: object = {}, fields = {}) {
  const tool = vercel.tools.find((each) => each.name === `vercel_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  const output = await tool.run(input, context(fields));
  expect(JSON.stringify(output)).not.toContain(FAKE_ENV_VALUE);
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return output as any;
}

const idsIn = (output: { deployments: { id: string }[] }) =>
  output.deployments.map(({ id }) => id);

test("list_projects says when there are more", async () => {
  const first = await call("list_projects", { limit: 2 });
  expect(first).toEqual({
    projects: [
      {
        id: "prj_app-0",
        name: "app-0",
        framework: null,
        repo: null,
        updatedAt: "2026-06-30T00:00:00.000Z",
      },
      expect.objectContaining({ name: "app-1" }),
    ],
    hasMore: true,
  });
  expect((await call("list_projects", { limit: 100 })).hasMore).toBe(true);
});

test("a name can't lead to another address", async () => {
  for (const name of [".", ".."]) {
    const message = `"${name}" is not a valid ID.`;
    await expect(call("get_project", { project: name })).rejects.toThrow(
      message,
    );
    await expect(call("get_deployment", { deployment: name })).rejects.toThrow(
      message,
    );
    await expect(call("get_domain", { domain: name })).rejects.toThrow(message);
  }
});

test("get_project shows its repo, targets and domains", async () => {
  expect(await call("get_project", { project: "site" })).toMatchObject({
    id: "prj_site",
    framework: "nextjs",
    repo: "github:example/site",
    productionBranch: "main",
    targets: {
      production: { deploymentId: "dpl_site1", state: "ready" },
      preview: null,
    },
    domains: [{ name: "www.example.com", verified: true }],
    hasMoreDomains: false,
  });
});

test("list_deployments filters by project, environment and state", async () => {
  const all = await call("list_deployments", { project: "site" });
  expect(all.deployments[0]).toEqual({
    id: "dpl_site1",
    project: "site",
    projectId: "prj_site",
    url: "site-1.vercel.app",
    state: "ready",
    target: "production",
    commit: { sha: "sha1", message: "Fix the header", ref: "main" },
    creator: "ada",
    createdAt: "2026-06-30T00:00:00.000Z",
  });
  expect(all.deployments.map(({ state }: { state: string }) => state)).toEqual([
    "ready",
    "error",
    "building",
    "blocked",
    "unknown",
  ]);

  const filtered = async (input: object) =>
    idsIn(await call("list_deployments", input));
  expect(await filtered({ state: "building" })).toEqual(["dpl_site3"]);
  expect(await filtered({ environment: "production" })).toEqual(["dpl_site1"]);
  expect(await filtered({ project: "prj_app-1" })).toEqual([]);
});

test("get_deployment takes an id or a whole address", async () => {
  const byId = await call("get_deployment", { deployment: "dpl_site2" });
  expect(byId).toMatchObject({
    id: "dpl_site2",
    state: "error",
    readySubstate: "PROMOTED",
    error: {
      code: "BUILD_FAILED",
      message: 'Command "bun run build" exited with 1',
      ...{ step: "buildStep", link: null },
    },
    aliases: ["www.example.com"],
    commit: { sha: "sha-from-git", message: "Fix the header", ref: "main" },
    timing: { ready: "2026-06-30T00:01:00.000Z" },
  });
  const address = "https://site-2.vercel.app/some/page?x=1";
  expect(await call("get_deployment", { deployment: address })).toEqual(byId);
  const working = await call("get_deployment", { deployment: "dpl_site1" });
  expect(working.error).toBeNull();
});

test("list_deployment_events shows the build log", async () => {
  const input = { deployment: "dpl_site2" };
  const { events } = await call("list_deployment_events", input);
  expect(events).toEqual([
    {
      type: "command",
      created: "2026-06-30T00:00:00.000Z",
      text: "bun run build",
    },
    expect.objectContaining({ text: "Type error: no such page" }),
    expect.objectContaining({ type: "exit", text: null }),
  ]);
  // A long log ends with what went wrong.
  const last = await call("list_deployment_events", { ...input, limit: 2 });
  expect(last).toMatchObject({
    events: [{ type: "stderr" }, { type: "exit" }],
    hasMore: true,
  });
  const first = { ...input, limit: 1, fromStart: true };
  expect(await call("list_deployment_events", first)).toMatchObject({
    events: [{ type: "command" }],
    hasMore: true,
  });
});

test("the way from all projects to a failed build needs no ID", async () => {
  const { projects } = await call("list_projects", { limit: 100 });
  expect(projects[0].name).toBe("app-0");
  const failed = { project: "site", state: "error" };
  const { deployments } = await call("list_deployments", failed);
  const deployment = deployments[0].id;
  expect((await call("get_deployment", { deployment })).error.code).toBe(
    "BUILD_FAILED",
  );
  const { events } = await call("list_deployment_events", { deployment });
  expect(JSON.stringify(events)).toContain("Type error: no such page");
});

test("list_domains lists the team's, or one project's", async () => {
  expect(await call("list_domains")).toMatchObject({
    domains: [
      { name: "example.com", verified: true, expiresAt: null },
      { name: "example.org", verified: false },
    ],
    hasMore: false,
  });
  expect(await call("list_domains", { project: "site" })).toMatchObject({
    domains: [{ name: "www.example.com", projectId: "prj_site" }],
  });
});

test("get_domain finds the project, even past the first page", async () => {
  expect(await call("get_domain", { domain: "WWW.example.com" })).toMatchObject(
    {
      config: { configuredBy: "CNAME", misconfigured: false },
      project: { projectId: "prj_site", projectName: "site" },
      attachment: { name: "www.example.com", verified: true },
    },
  );
  expect(await call("get_domain", { domain: "unused.com" })).toMatchObject({
    project: null,
    attachment: null,
  });
});

test("a refusal says what's wrong", async () => {
  await expect(call("get_project", { project: "nope" })).rejects.toMatchObject({
    code: "not_found",
    message: "Vercel: Project not found.",
  });
  await expect(call("list_projects", {}, { token: "old" })).rejects.toThrow(
    "api.vercel.com rejected the key.",
  );
  await expect(call("list_projects", {}, { team: "" })).rejects.toMatchObject({
    code: "missing_key",
  });
});

test("the status check shows the default project's production", async () => {
  expect(await vercel.status(context())).toEqual({
    team: FAKE_VERCEL_TEAM,
    warning: null,
  });
  expect(await vercel.status(context({ defaultProject: "site" }))).toEqual({
    team: FAKE_VERCEL_TEAM,
    project: "site",
    production: "ready",
    deployedAt: "2026-06-30T00:00:00.000Z",
    warning: null,
  });
  await expect(vercel.status(context({ team: "other" }))).rejects.toThrow();
});

const connection = vercel.connection as InstalledApp;
const { clientId, clientSecret } = FAKE_VERCEL_APP;

/** What tools get once the user pressed Connect. */
const connectedTo = (
  installationId: string,
  fields: Record<string, string> = {},
): ToolContext => ({
  userId: "user_owner",
  keys: {
    read: async () => ({
      ...{ clientId, clientSecret, installationId, teamId: "team_1" },
      ...fields,
    }),
  },
});

const run = (name: string, input: object, context: ToolContext) => {
  const tool = vercel.tools.find((each) => each.name === `vercel_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  return tool.run(input, context);
};

const ONE_OF_EACH: [string, object][] = [
  ["list_projects", { limit: 3 }],
  ["get_project", { project: "site" }],
  ["list_deployments", { project: "site" }],
  ["get_deployment", { deployment: "dpl_site2" }],
  ["list_deployment_events", { deployment: "dpl_site2" }],
  ["list_domains", {}],
  ["list_domains", { project: "site" }],
  ["get_domain", { domain: "www.example.com" }],
  ["list_env_vars", { project: "site" }],
];

// Those that change something are in vercel-changes.test.ts.
test("every tool that looks answers the same through the button as with a token", async () => {
  const names = new Set(ONE_OF_EACH.map(([name]) => `vercel_${name}`));
  const looks = vercel.tools.filter(({ effect }) => effect === "read");
  expect(names).toEqual(new Set(looks.map(({ name }) => name)));
  for (const [name, input] of ONE_OF_EACH) {
    const before = countTokens();
    // What the button leaves closed there is in vercel-changes.test.ts.
    const installation =
      name === "list_env_vars" ? FOR_ALL_VARIABLES : FAKE_INSTALLATION;
    const answer = await run(name, input, connectedTo(installation));
    expect(answer).toEqual(await run(name, input, context()));
    // However many requests it takes.
    expect([name, countTokens() - before]).toEqual([name, 1]);
  }
});

test("the status check names the team, and only hints at a missing permission", async () => {
  // Nobody knows for sure how Vercel writes them.
  for (const complete of [FAKE_INSTALLATION, OTHER_WORDS]) {
    expect(await vercel.status(connectedTo(complete))).toEqual({
      team: FAKE_VERCEL_TEAM,
      warning: null,
    });
  }
  const defaults = { defaultProject: "site" };
  expect(
    await vercel.status(connectedTo(FAKE_INSTALLATION, defaults)),
  ).toMatchObject({ team: FAKE_VERCEL_TEAM, production: "ready" });

  const limited = connectedTo(WITHOUT_DOMAINS);
  expect(await vercel.status(limited)).toEqual({
    team: FAKE_VERCEL_TEAM,
    warning:
      "Vercel may be missing permissions: Domains. Each needs at least Read. Agent Tools may not change these on Vercel: Deployments, Project Environment Variables. Tools that do need Read and write for them.",
  });
  expect(await vercel.inspect?.(limited, new Set())).toMatchObject({
    grants: [],
    permissionHints: [
      { label: "Domains", level: "read" },
      { label: "Deployments", level: "read and write" },
      { label: "Project Environment Variables", level: "read and write" },
    ],
  });
  expect(await vercel.status(connectedTo(WITHOUT_TEAM_NAME))).toEqual({
    team: "team_1",
    warning:
      "Vercel may be missing permissions: Teams. Each needs at least Read.",
  });
  // The other tools still work.
  await run("list_projects", {}, limited);
  await expect(run("list_domains", {}, limited)).rejects.toMatchObject({
    code: "unauthorized",
    message: expect.stringContaining("Vercel doesn't let Agent Tools see that"),
  });
});

test("once it's removed at Vercel, everything says to connect again", async () => {
  const removed = connectedTo(REMOVED_INSTALLATION);
  const gone = {
    code: "unauthorized",
    message: expect.stringContaining("Connect Vercel again"),
  };
  await expect(vercel.status(removed)).rejects.toMatchObject(gone);
  await expect(run("list_projects", {}, removed)).rejects.toMatchObject(gone);
});

const redirectUri = "https://tools.example.com/connectors/vercel/callback";

/** Goes to Vercel's page and installs it there. */
async function answerOf(installationId?: string) {
  const page = await connection.installPage(FAKE_VERCEL_APP, {
    state: "state/&=",
    redirectUri,
  });
  expect(page).toBe(
    "https://vercel.com/example/~/integrations/agent-tools?state=state%2F%26%3D",
  );
  const { code } = installVercel(new URL(page), installationId);
  return { code, issuer: undefined, verifier: "", redirectUri };
}

test("Connect takes the installation from Vercel's own answer, and keeps no token", async () => {
  expect(await connection.find(FAKE_VERCEL_APP, await answerOf())).toEqual({
    installationId: FAKE_INSTALLATION,
    teamId: "team_1",
  });

  // Others can install it too, so there is no looking for one without a code.
  expect(await connection.find(FAKE_VERCEL_APP)).toBeUndefined();
  const denied = { ...(await answerOf()), code: undefined };
  expect(await connection.find(FAKE_VERCEL_APP, denied)).toBeUndefined();
});

test("Connect refuses every team but this server's, by the name that Vercel gives", async () => {
  const wrongTeam = "Vercel was not connected, because this isn't the team";
  for (const [installationId, message] of [
    [ON_ANOTHER_TEAM, `${wrongTeam} example. Remove Agent Tools from the`],
    [WITHOUT_TEAM, `${wrongTeam} example. Remove Agent Tools from the`],
    [WITHOUT_TEAM_NAME, "it didn't say which team this is"],
  ] as const) {
    await expect(
      connection.find(FAKE_VERCEL_APP, await answerOf(installationId)),
    ).rejects.toMatchObject({
      code: "unauthorized",
      message: expect.stringContaining(message),
    });
  }
  // The same installation, on a server that's for that other team.
  const theirs = { ...FAKE_VERCEL_APP, team: "somebody-else" };
  expect(
    await connection.find(theirs, await answerOf(ON_ANOTHER_TEAM)),
  ).toEqual({
    installationId: ON_ANOTHER_TEAM,
    teamId: "team_2",
  });
});

test("Vercel is the only service that may leave out the state", () => {
  const without = connectors.filter(
    ({ connection }) =>
      connection?.kind === "installed" && connection.mayLeaveOutState,
  );
  expect(without.map(({ service }) => service)).toEqual(["vercel"]);
});

test("Connect refuses a code that was used, or that Vercel didn't make", async () => {
  const answer = await answerOf();
  await connection.find(FAKE_VERCEL_APP, answer);
  for (const wrong of [answer, { ...answer, code: "made-up" }]) {
    await expect(connection.find(FAKE_VERCEL_APP, wrong)).rejects.toMatchObject(
      {
        code: "unauthorized",
        message:
          "Vercel didn't accept the code it sent, because it was used already or is too old. Press Connect again.",
      },
    );
  }
});

test("the server's app is checked before it's used", async () => {
  const check = (values: object) =>
    connection.app.check({ ...FAKE_VERCEL_APP, ...values });
  const before = countTokens();
  await check({});
  expect(countTokens()).toBe(before);
  for (const [values, message] of [
    [{ clientId: "oac_other" }, "rejected the integration's client ID or"],
    [{ clientSecret: "wrong" }, "rejected the integration's client ID or"],
    [{ slug: "https://vercel.com/x" }, "The integration's slug has only"],
    [{ slug: "../../new" }, "The integration's slug has only"],
    [{ slug: "a".repeat(33) }, "The integration's slug has only"],
    [{ team: "Example" }, "The team's slug has only"],
    [{ team: "example/~" }, "The team's slug has only"],
  ] as const) {
    await expect(check(values)).rejects.toMatchObject({
      name: "ToolError",
      message: expect.stringContaining(message),
    });
  }
  const wrong = { ...FAKE_VERCEL_APP, clientSecret: "wrong" };
  await expect(connection.find(wrong, await answerOf())).rejects.toThrow(
    "rejected the integration's client ID or client secret",
  );
});
