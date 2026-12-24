import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCli } from "./cli-binary";

let folder: string;
let cli: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-build-"));
  cli = join(folder, "agent-tools");
  await buildCli(cli);
}, 60_000);

afterAll(() => rm(folder, { recursive: true }));

test("the folder it runs in can't run code in it, or change its settings", async () => {
  const [home, stranger] = [join(folder, "home"), join(folder, "stranger")];
  await mkdir(join(home, ".config/agent-tools"), { recursive: true });
  await writeFile(
    join(home, ".config/agent-tools/login.json"),
    JSON.stringify({ app: "http://127.0.0.1:1", token: "atm_test" }),
  );
  const proxy = Bun.serve({ port: 0, fetch: () => Response.json({}) });
  await mkdir(stranger);
  await writeFile(join(stranger, "bunfig.toml"), 'preload = ["./code.ts"]\n');
  await writeFile(join(stranger, "code.ts"), 'console.log("Ran the code.");');
  await writeFile(join(stranger, ".env"), `HTTP_PROXY=${proxy.url}\n`);

  const child = Bun.spawn([cli, "status"], {
    cwd: stranger,
    env: { HOME: home },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  await proxy.stop(true);
  expect(stdout).toBe("");
  // With the proxy, there would be an answer.
  expect(stderr).toContain("http://127.0.0.1:1 did not answer.");
});
