import { expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { vercel } from "@agent-tools/vercel";
import {
  FAKE_ENV_VALUE,
  FAKE_VERCEL_TEAM,
  FAKE_VERCEL_TOKEN,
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

test("every tool only reads", () => {
  expect(vercel.tools).toHaveLength(7);
  for (const { effect } of vercel.tools) expect(effect).toBe("read");
});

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
    aliases: ["www.example.com"],
    commit: { sha: "sha-from-git", message: "Fix the header", ref: "main" },
    timing: { ready: "2026-06-30T00:01:00.000Z" },
  });
  const address = "https://site-2.vercel.app/some/page?x=1";
  expect(await call("get_deployment", { deployment: address })).toEqual(byId);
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
  const one = await call("list_deployment_events", { ...input, limit: 1 });
  expect(one.events).toHaveLength(1);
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
  expect(await vercel.status(context())).toEqual({ team: FAKE_VERCEL_TEAM });
  expect(await vercel.status(context({ defaultProject: "site" }))).toEqual({
    team: FAKE_VERCEL_TEAM,
    project: "site",
    production: "ready",
    deployedAt: "2026-06-30T00:00:00.000Z",
  });
  await expect(vercel.status(context({ team: "other" }))).rejects.toThrow();
});
