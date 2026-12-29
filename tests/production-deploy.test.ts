import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { canSkipProduction } from "../.github/vercel/skip-deploy";

let repo: string;
let deployed: string;

function git(...args: string[]) {
  const result = Bun.spawnSync(["git", ...args], { cwd: repo });
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  return result.stdout.toString().trim();
}

function commit(path: string, contents = "changed") {
  const file = join(repo, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, contents);
  git("add", "--", path);
  git("commit", "-qm", "Fixture");
  return git("rev-parse", "HEAD");
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "production-deploy-"));
  git("init", "-q");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.test");
  deployed = commit("apps/mcp/index.ts", "initial");
});

afterEach(() => rmSync(repo, { recursive: true, force: true }));

const production = () => ({
  name: "agent-tools",
  target: "production",
  readyState: "READY",
  meta: { agentToolsCommit: deployed },
});

function decide(head: string, response = Response.json(production())) {
  return canSkipProduction(
    {
      GITHUB_SHA: head,
      VERCEL_ORG_ID: "team_fixture",
      VERCEL_PRODUCTION_HOST: "production.example.test",
      VERCEL_TOKEN: "synthetic",
    },
    repo,
    async (url) => {
      expect(String(url)).toBe(
        "https://api.vercel.com/v13/deployments/production.example.test?teamId=team_fixture",
      );
      return response;
    },
  );
}

test("documentation and test changes can leave production in place", async () => {
  const docs = commit("docs/setup.md");
  expect(await decide(docs)).toBe(true);
  const readme = commit("README.md");
  expect(await decide(readme)).toBe(true);
  const tests = commit("tests/example.test.ts");
  expect(await decide(tests)).toBe(true);
});

test("a skipped docs merge stays in the diff until an app merge deploys", async () => {
  const docs = commit("docs/setup.md");
  expect(await decide(docs)).toBe(true);
  const app = commit("apps/mcp/index.ts");
  expect(await decide(app)).toBe(false);
  const moreDocs = commit("docs/setup.md", "another change");
  expect(await decide(moreDocs)).toBe(false);
  deployed = app;
  expect(await decide(moreDocs)).toBe(true);
});

test.each([
  "apps/cli/index.ts",
  "scripts/generate.ts",
  "tests/package.json",
  ".github/workflows/ci.yml",
  "new-build-input",
  "new-folder/README.md",
])("%s requires a deploy", async (path) => {
  expect(await decide(commit(path))).toBe(false);
});

test("a move from an app path into docs requires a deploy", async () => {
  mkdirSync(join(repo, "docs"));
  git("mv", "apps/mcp/index.ts", "docs/example.ts");
  git("commit", "-qm", "Move fixture");
  expect(await decide(git("rev-parse", "HEAD"))).toBe(false);
});

test("an unverified production commit requires a deploy", async () => {
  const docs = commit("docs/setup.md");
  for (const response of [
    new Response(null, { status: 403 }),
    new Response("invalid JSON"),
    Response.json({ ...production(), target: null }),
    Response.json({ ...production(), readyState: "ERROR" }),
    Response.json({ ...production(), meta: {} }),
    Response.json({
      ...production(),
      meta: { agentToolsCommit: "0".repeat(40) },
    }),
  ]) {
    expect(await decide(docs, response)).toBe(false);
  }
});
