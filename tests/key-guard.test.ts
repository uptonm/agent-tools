import { afterAll, beforeAll, expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = join(import.meta.dir, "..");
const GUARD = "Read keys through KeyStore (context.keys), not directly.";
const DIRECT_READ = "export const key = process.env.LINEAR_API_KEY;";

let project: string;

/** Lints one file under the repo's real lint config and returns what it reports. */
async function lint(path: string, source: string): Promise<string[]> {
  const file = join(project, path);
  await Bun.write(file, `${source}\n`);
  const biome = join(REPO, "node_modules/.bin/biome");
  const { stdout } = Bun.spawnSync(
    [biome, "lint", "--reporter=json", "--vcs-enabled=false", file],
    { cwd: project },
  );
  const { summary, diagnostics } = JSON.parse(stdout.toString());
  expect(summary.changed + summary.unchanged).toBe(1);
  return diagnostics.map((found: { message: string }) => found.message);
}

beforeAll(async () => {
  project = await mkdtemp(join(tmpdir(), "key-guard-"));
  await cp(join(REPO, "biome.json"), join(project, "biome.json"));
  await cp(join(REPO, "lint"), join(project, "lint"), { recursive: true });
});

afterAll(() => rm(project, { recursive: true }));

test.each([
  DIRECT_READ,
  'export const key = process["env"].LINEAR_API_KEY;',
  "export const { env } = process;",
  "export const { env: settings } = Bun;",
  "const alias = process;\nexport const key = alias.env.LINEAR_API_KEY;",
  "export const key = Bun.env.LINEAR_API_KEY;",
  'export const key = Bun.secrets.get({ service: "a", name: "b" });',
  "export const key = import.meta.env.LINEAR_API_KEY;",
  'import { env } from "node:process";\nexport const key = env.LINEAR_API_KEY;',
  'import { env as e } from "bun";\nexport const key = e.LINEAR_API_KEY;',
])("a connector cannot read a key directly: %s", async (source) => {
  expect(await lint("packages/linear/leak.ts", source)).toContain(GUARD);
});

test.each(["apps/mcp/leak.ts", "apps/mcp/db/leak.ts", "apps/cli/leak.ts"])(
  "%s cannot read a key directly either",
  async (path) => {
    expect(await lint(path, DIRECT_READ)).toContain(GUARD);
  },
);

test("a connector escapes a path only with pathPart", async () => {
  const source = "export const path = encodeURIComponent('..');";
  expect(await lint("packages/linear/path.ts", source)).toContain(
    "Do not use the global variable encodeURIComponent.",
  );
});

test("the hosted app's settings file can", async () => {
  expect(await lint("apps/mcp/server/settings.ts", DIRECT_READ)).toEqual([]);
});

test("other uses of process are fine", async () => {
  const source = "export const args = process.argv;";
  expect(await lint("apps/cli/leak.ts", source)).toEqual([]);
});
