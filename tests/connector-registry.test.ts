import { expect, test } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateRegistry } from "../packages/catalog/generate";
import { checkGenerated } from "../scripts/check-generated";

const root = join(import.meta.dir, "..");

async function repository() {
  const repo = await mkdtemp(join(tmpdir(), "agent-tools-registry-"));
  const git = (...args: string[]) => {
    const result = Bun.spawnSync(
      [
        "git",
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        ...args,
      ],
      { cwd: repo },
    );
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
    return result.stdout.toString().trim();
  };
  git("init", "--initial-branch=main");
  await copyFile(join(root, ".gitignore"), join(repo, ".gitignore"));
  return {
    repo,
    git,
    remove: () => rm(repo, { recursive: true, force: true }),
  };
}

test("parallel registrations merge and reach the hosted and CLI catalogs", async () => {
  const { repo, git, remove } = await repository();
  const packages = join(repo, "packages");
  const catalog = join(packages, "catalog");
  try {
    await mkdir(catalog, { recursive: true });
    for (const name of ["index.ts", "home-box.ts", "serve.ts"]) {
      await copyFile(
        join(root, "packages", "catalog", name),
        join(catalog, name),
      );
    }
    await Bun.write(
      join(packages, "acme", "index.ts"),
      'export const acme = { service: "acme", runsOn: "hosted", tools: ["read"] };\n',
    );
    await Bun.write(
      join(packages, "device", "serve.ts"),
      'export const served = { service: "device", tools: ["scan"] };\n',
    );
    await Bun.write(
      join(packages, "device", "index.ts"),
      'import { served } from "./serve";\nexport const device = { ...served, runsOn: "home-box" };\n',
    );
    git("add", ".");
    git("commit", "-m", "Add the test connector implementations");

    async function register(service: string, runsOn: string) {
      const path = `packages/${service}/registration.json`;
      await Bun.write(
        join(repo, path),
        JSON.stringify({ export: service, runsOn, order: 10 }),
      );
      await Bun.write(join(packages, service, "api", "calls.json"), "{}");
      await Bun.write(join(packages, service, "api", "odd-reads.json"), "[]");
      await generateRegistry(packages);
      git("add", ".");
      expect(git("diff", "--cached", "--name-only")).toBe(path);
      git("commit", "-m", `Register ${service}`);
    }

    git("switch", "-c", "acme");
    await register("acme", "hosted");
    git("switch", "-c", "device", "main");
    await register("device", "home-box");
    git("merge", "--no-ff", "--no-edit", "acme");
    checkGenerated(repo);

    await generateRegistry(packages);
    const { connectors, catalog: tools } = await import(
      join(catalog, "index.ts")
    );
    const { homeBoxConnectors } = await import(join(catalog, "home-box.ts"));
    const { servedConnectors } = await import(join(catalog, "serve.ts"));
    expect(connectors).toEqual([
      { service: "acme", runsOn: "hosted", tools: ["read"] },
      { service: "device", runsOn: "home-box", tools: ["scan"] },
    ]);
    expect(tools).toEqual(["read", "scan"]);
    expect(homeBoxConnectors).toEqual([connectors[1]]);
    expect(servedConnectors).toEqual([{ service: "device", tools: ["scan"] }]);
  } finally {
    await remove();
  }
});

test("a forced addition of generated output fails the Git check", async () => {
  const { repo, git, remove } = await repository();
  try {
    const files = [
      "packages/acme/api/calls.json",
      "packages/acme/api/odd-reads.json",
      "packages/catalog/hosted.generated.ts",
      "packages/internal/key-store/services.generated.ts",
    ];
    for (const file of files) await Bun.write(join(repo, file), "");
    checkGenerated(repo);
    git("add", "--force", ...files);
    const message = ["Generated files are tracked by Git:", ...files].join(
      "\n",
    );
    expect(() => checkGenerated(repo)).toThrow(message);
  } finally {
    await remove();
  }
});
