import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import type { ApiCall } from "@agent-tools/internal/api";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { permissionsOf } from "../packages/github/api/send";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import { installedRepos, REPO } from "./fake-github-data";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { callAs } from "./mcp-caller";
import { switchReposOn } from "./switch-repos-on";

const github = connectors.find(({ service }) => service === "github");
if (!github) throw new Error("GitHub is missing.");
const generated = await loadApi(github);
if (!generated) throw new Error("GitHub API tools are missing.");

function callFor(path: string, method: ApiCall["method"] = "GET") {
  const call = generated?.api.calls.find(
    (call) => call.path === path && call.method === method,
  );
  if (!call) throw new Error(`No API call for ${method} ${path}.`);
  return call;
}

test("a Pages health check gets only its Pages right and temporary addresses stay out", () => {
  expect(callFor("/repos/{owner}/{repo}/pages/health").effect).toBe("write");
  expect(permissionsOf("GET", "/repos/octo/widgets/pages/health")).toEqual({
    pages: "write",
  });
  expect(
    callFor("/repos/{owner}/{repo}/dependency-graph/sbom/generate-report")
      .effect,
  ).toBe("write");
  for (const path of [
    "/orgs/{org}/copilot/metrics/reports/organization-1-day",
    "/repos/{owner}/{repo}/actions/artifacts/{artifact_id}/{archive_format}",
    "/repos/{owner}/{repo}/contents/{path}",
    "/repos/{owner}/{repo}/dependency-graph/sbom/fetch-report/{sbom_uuid}",
    "/repos/{owner}/{repo}/hooks/{hook_id}/config",
    "/user/emails",
  ]) {
    expect(generated.api.leftOut).toContainEqual({ method: "GET", path });
    expect(generated.api.config.never({ method: "GET", path })).toBeDefined();
    expect(
      generated.api.calls.some(
        (call) => call.method === "GET" && call.path === path,
      ),
    ).toBe(false);
  }
  expect(
    callFor("/repos/{owner}/{repo}/contents/{path}", "DELETE").before,
  ).toBeUndefined();
  expect(generated.api.leftOut).toContainEqual({
    method: "POST",
    path: "/repos/{owner}/{repo}/keys",
  });
  expect(
    generated.api.config.never({
      method: "GET",
      path: "/repos/octo/hooks/languages",
    }),
  ).toBeUndefined();
  expect(
    generated.api.config.never({
      method: "POST",
      path: "/repos/octo/hooks/keys",
    }),
  ).toBeDefined();
  expect(generated.api.leftOut).toContainEqual({
    method: "PATCH",
    path: "/orgs/{org}",
  });
  const variable = callFor("/repos/{owner}/{repo}/actions/variables", "POST");
  expect(variable.inputs).toContainEqual(
    expect.objectContaining({ name: "value", secret: true }),
  );
  expect(generated.api.calls.some(({ path }) => path === "/graphql")).toBe(
    false,
  );
});

test("GitHub approval input hides variable values and encrypted payloads", () => {
  for (const [method, path, name] of [
    ["POST", "/repos/{owner}/{repo}/actions/variables", "value"],
    [
      "PUT",
      "/repos/{owner}/{repo}/actions/secrets/{secret_name}",
      "encrypted_value",
    ],
    ["POST", "/orgs/{org}/private-registries", "encrypted_value"],
  ] as const) {
    const call = callFor(path, method);
    expect(generated.api.config.bodySecret?.(call, name)).toBe(true);
    expect(
      generated.byName.get(call.name)?.inputForApproval?.(name, "fixture-only"),
    ).toBe("[hidden, 12 characters]");
  }
  const unrelated = callFor(
    "/repos/{owner}/{repo}/issues/{issue_number}/issue-field-values",
    "PUT",
  );
  expect(generated.api.config.bodySecret?.(unrelated, "value")).toBe(false);
});

test("generated GitHub tools keep repository workflow settings and changes in their own groups", () => {
  const repo = "/repos/{owner}/{repo}";
  for (const [method, path] of [
    ["POST", "/dispatches"],
    ["POST", "/actions/runs/{run_id}/approve"],
    ["PUT", "/pulls/{pull_number}/merge-async"],
    ["PUT", "/pulls/{pull_number}/update-branch"],
    ["PATCH", "/git/refs/{ref}"],
    ["DELETE", "/git/refs/{ref}"],
    ["POST", "/branches/{branch}/rename"],
    ["POST", "/code-scanning/alerts/{alert_number}/autofix/commits"],
    ["POST", "/code-scanning/agentic-autofixes"],
    ["PATCH", "/releases/{release_id}"],
  ] as const) {
    expect(generated.api.leftOut).toContainEqual({ method, path: repo + path });
    expect(
      generated.api.config.never({ method, path: repo + path }),
    ).toBeDefined();
  }
  for (const change of ["enable", "disable"]) {
    expect(
      callFor(`${repo}/actions/workflows/{workflow_id}/${change}`, "PUT").group,
    ).toBe("github/repo-settings");
  }
  expect(callFor(`${repo}/actions/jobs/{job_id}/rerun`, "POST").group).toBe(
    "github/builds",
  );
});

test("GitHub API access, one right on the key, secrets and a missing group through MCP", async () => {
  const fake = startFakeGithub();
  const undo = rerouteGithub(fake.url);
  const stack = await startInProcess();
  const original = globalThis.fetch;
  let sends = 0;
  let reports = 0;
  const changes: string[] = [];
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const address = `/repos/${REPO}`;
      if (
        url.host === "api.github.com" &&
        url.pathname.startsWith(`${address}/branches/`)
      ) {
        const branch = url.pathname.slice(`${address}/branches/`.length);
        if (branch === "missing") return Response.json({}, { status: 404 });
        return Response.json({
          name: branch === "renamed" ? "main" : branch,
          protected: branch === "protected-fixture",
        });
      }
      if (
        url.host === "api.github.com" &&
        url.pathname.startsWith(`${address}/rules/branches/`)
      )
        return Response.json(
          url.pathname.endsWith("/with-rules")
            ? [{ type: "pull_request" }]
            : [],
        );
      if (
        url.host === "api.github.com" &&
        ((init?.method === "POST" &&
          [`${address}/merges`, `${address}/merge-upstream`].includes(
            url.pathname,
          )) ||
          (init?.method === "DELETE" &&
            url.pathname === `${address}/contents/fixture.md`))
      ) {
        changes.push(url.pathname);
        return Response.json({ changed: true });
      }
      if (
        url.host === "api.github.com" &&
        url.pathname === `/repos/${REPO}/dependency-graph/sbom/generate-report`
      ) {
        reports++;
        return Response.json({ error: "busy" }, { status: 503 });
      }
      if (
        /^\/repos\/[^/]+\/[^/]+\/languages$/.test(url.pathname) &&
        (input instanceof Request ? input.method : init?.method) !== "POST"
      ) {
        expect(init?.redirect).toBe("manual");
        sends++;
        return Response.json({
          TypeScript: 12,
          privateKey: "fixture-only-private",
          token: "ghs_fixture_only_token_value",
        });
      }
      return original(input, init);
    },
    original,
  );
  try {
    const { app: installed, pem } = fake.register({ permissions: PERMISSIONS });
    installed.isInstalled = true;
    process.env.GITHUB_APP_ID = String(installed.id);
    process.env.GITHUB_PRIVATE_KEY = pem;
    const app = await import("../apps/mcp/db/agents");
    const { saveConnection } = await import("../apps/mcp/db/connections");
    const { changeFields } = await import("../apps/mcp/db/key-store");
    const { callTool } = await import("../apps/mcp/calls/call-tool");
    await saveConnection(OWNER, "github", {
      installationId: `${installed.id * 10}`,
    });
    await changeFields(OWNER, "github", () => ({ defaultRepo: REPO }));
    const clientId = "github-api-test";
    await app.addAgent(OWNER, {
      clientId,
      name: "Muse",
      returnsTo: "https://agent.example",
    });
    const id = (
      await stack.database.query("select id from agents where client_id = $1", [
        clientId,
      ])
    ).rows[0].id as string;
    await app.allowAgent(OWNER, id, standard());
    await app.setToolList(OWNER, id, "all");
    const caller = async () => {
      const agent = await app.findAgent(OWNER, id);
      if (!agent) throw new Error("Expected the test agent.");
      return agent;
    };
    const languages = callFor("/repos/{owner}/{repo}/languages");
    const input = { owner: "octo", repo: "widgets" };
    expect((await callAs(await caller(), languages.name, input)).isError).toBe(
      true,
    );
    expect(
      (await callTool(await caller(), "mcp", languages.name, input)).ok,
    ).toBe(false);
    expect(sends).toBe(0);

    const allowed = change(
      standard(),
      ...generated.api.config.groups.map(
        ({ name }) =>
          ({
            group: name,
            setting: {
              reads: "allow",
              writes: "allow",
              upTo: generated.api.update,
            },
          }) as const,
      ),
    );
    await app.resetPermissions(OWNER, id, allowed);

    const noRepos = await callAs(await caller(), "call_tool", {
      name: languages.name,
      input,
    });
    expect(noRepos.isError).toBe(true);
    expect(noRepos.text).toContain("No repo is switched on");
    const widgets = installedRepos.find(({ full_name }) => full_name === REPO);
    const another = installedRepos.find(
      ({ full_name }) => full_name === "octo/repo-1",
    );
    if (!widgets || !another) throw new Error("Missing fake repos.");
    await switchReposOn(stack.database, OWNER, widgets, another);

    const before = fake.given.length;
    const foreign = await callAs(await caller(), "call_tool", {
      name: languages.name,
      input: { ...input, owner: "other-owner" },
    });
    expect(foreign.isError).toBe(true);
    expect(foreign.text).toContain("different account");
    expect(fake.given).toHaveLength(before);
    expect(sends).toBe(0);
    const members = callFor("/orgs/{org}/members");
    const otherOrg = await callAs(await caller(), "call_tool", {
      name: members.name,
      input: { org: "other-owner" },
    });
    expect(otherOrg.isError).toBe(true);
    expect(otherOrg.text).toContain("different account");
    expect(fake.given).toHaveLength(before);
    const success = await callAs(await caller(), "call_tool", {
      name: languages.name,
      input,
    });
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain("TypeScript");
    expect(success.text).not.toContain("fixture-only-private");
    expect(success.text).not.toContain("ghs_fixture_only_token_value");
    expect(fake.given[before]).toEqual({ metadata: "read" });
    expect(fake.givenTo.at(-2)).toEqual([widgets.id, another.id]);
    const granted = fake.given[before + 1];
    expect(granted).toEqual({ metadata: "read" });
    expect(fake.givenTo.at(-1)).toEqual([widgets.id]);

    const report = await callAs(await caller(), "call_tool", {
      name: callFor(
        "/repos/{owner}/{repo}/dependency-graph/sbom/generate-report",
      ).name,
      input: { ...input, confirm: true },
    });
    expect(report.isError).toBe(true);
    expect(report.text).toContain("did not confirm the change");
    expect(reports).toBe(1);

    const merge = callFor("/repos/{owner}/{repo}/merges", "POST");
    for (const base of [
      "main",
      "protected-fixture",
      "with-rules",
      "renamed",
      "missing",
    ]) {
      const refused = await callAs(await caller(), merge.name, {
        ...input,
        base,
        head: "work",
        confirm: true,
      });
      expect(refused.isError).toBe(true);
      expect(refused.text).toContain("Choose a branch");
    }
    const sync = callFor("/repos/{owner}/{repo}/merge-upstream", "POST");
    expect(
      (
        await callAs(await caller(), sync.name, {
          ...input,
          branch: "main",
          confirm: true,
        })
      ).isError,
    ).toBe(true);
    const remove = callFor("/repos/{owner}/{repo}/contents/{path}", "DELETE");
    const file = {
      ...input,
      path: "fixture.md",
      message: "Remove fixture",
      sha: "1".repeat(40),
      confirm: true,
    };
    expect((await callAs(await caller(), remove.name, file)).isError).toBe(
      true,
    );
    expect(changes).toEqual([]);
    expect(
      (
        await callAs(await caller(), merge.name, {
          ...input,
          base: "work",
          head: "other-work",
          confirm: true,
        })
      ).isError,
    ).not.toBe(true);
    expect(
      (
        await callAs(await caller(), sync.name, {
          ...input,
          branch: "work",
          confirm: true,
        })
      ).isError,
    ).not.toBe(true);
    expect(
      (
        await callAs(await caller(), remove.name, {
          ...file,
          branch: "work",
        })
      ).isError,
    ).not.toBe(true);
    expect(changes).toEqual([
      `/repos/${REPO}/merges`,
      `/repos/${REPO}/merge-upstream`,
      `/repos/${REPO}/contents/fixture.md`,
    ]);

    const afterSuccess = sends;
    const publicButOff = await callAs(await caller(), "call_tool", {
      name: languages.name,
      input: { ...input, repo: "repo-0" },
    });
    expect(publicButOff.isError).toBe(true);
    expect(publicButOff.text).toContain("isn't switched on");
    expect(sends).toBe(afterSuccess);

    await app.changePermissions(OWNER, id, {
      tool: languages.name,
      setting: "off",
      since: languages.since,
    });
    expect((await callAs(await caller(), languages.name, input)).isError).toBe(
      true,
    );
  } finally {
    globalThis.fetch = original;
    undo();
    delete process.env.GITHUB_APP_ID;
    delete process.env.GITHUB_PRIVATE_KEY;
    await stack.stop();
    await fake.stop();
  }
}, 60_000);
