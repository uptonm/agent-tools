import { cp, mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { freePort } from "./local-stack";

const REPO = join(import.meta.dir, "..");

/** Builds the CLI as a release does, from `repo`. */
export async function buildCli(outfile: string, repo = REPO) {
  const { exitCode, stderr } = Bun.spawnSync(
    ["sh", "apps/cli/build.sh", "--outfile", outfile],
    { cwd: repo, stdout: "ignore", stderr: "pipe" },
  );
  if (exitCode !== 0) throw new Error(stderr.toString());
}

/** Builds a CLI from an older copy of this repo, which `makeOlder` edits. */
export async function buildOlderCli(
  folder: string,
  makeOlder: (repo: string) => Promise<void>,
) {
  const repo = join(folder, "older-repo");
  await mkdir(join(repo, "node_modules"), { recursive: true });
  for (const path of ["packages", "apps/cli", "package.json"]) {
    await cp(join(REPO, path), join(repo, path), {
      recursive: true,
      verbatimSymlinks: true,
    });
  }
  // What the packages' own links point to.
  await symlink(
    join(REPO, "node_modules/.bun"),
    join(repo, "node_modules/.bun"),
  );
  await makeOlder(repo);
  const outfile = join(folder, "older-agent-tools");
  await buildCli(outfile, repo);
  return outfile;
}

/** Runs the real `serve` in a machine's home folder. */
export async function startServe(
  cli: string,
  { home, port }: { home: string; port?: number },
) {
  const onPort = port ?? (await freePort());
  const child = Bun.spawn([cli, "serve", "--port", String(onPort)], {
    env: { HOME: home },
    stdout: "pipe",
    stderr: "pipe",
  });
  let output = "";
  const read = async (stream: ReadableStream<Uint8Array>) => {
    for await (const chunk of stream) output += Buffer.from(chunk).toString();
  };
  void read(child.stdout);
  void read(child.stderr);

  async function waitFor(text: string) {
    const deadline = Date.now() + 10_000;
    while (!output.includes(text)) {
      if (Date.now() > deadline) throw new Error(`No "${text}" in: ${output}`);
      await Bun.sleep(20);
    }
  }
  await waitFor("Listening on");
  return {
    port: onPort,
    waitFor,
    /** Everything it printed. */
    output: () => output,
    async stop() {
      child.kill();
      await child.exited;
    },
  };
}
