import { cp, mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { freePort } from "./postgres";

const REPO = join(import.meta.dir, "..");

/** Builds the CLI as a release does, from `repo`. With a number, it is that release. */
export async function buildCli(outfile: string, repo = REPO, release?: number) {
  const number = release ? ["--define", `RELEASE=${release}`] : [];
  const { exitCode, stderr } = Bun.spawnSync(
    ["sh", "apps/cli/build.sh", ...number, "--outfile", outfile],
    { cwd: repo, stdout: "ignore", stderr: "pipe" },
  );
  if (exitCode !== 0) throw new Error(stderr.toString());
}

/** Builds a CLI from a copy of this repo that `edit` changes, such as an older one. */
export async function buildEditedCli(
  folder: string,
  edit: (repo: string) => Promise<void>,
) {
  const repo = join(folder, "edited-repo");
  await mkdir(join(repo, "node_modules"), { recursive: true });
  for (const path of ["packages", "apps/cli", "package.json"]) {
    await cp(join(REPO, path), join(repo, path), {
      recursive: true,
      verbatimSymlinks: true,
      filter: (source) => !source.endsWith(".generated.ts"),
    });
  }
  // What the packages' own links point to.
  await symlink(
    join(REPO, "node_modules/.bun"),
    join(repo, "node_modules/.bun"),
  );
  await edit(repo);
  const outfile = join(folder, "edited-agent-tools");
  await buildCli(outfile, repo);
  return outfile;
}

/** Runs the real `serve` in a machine's home folder. */
export async function startServe(
  cli: string,
  {
    home,
    port,
    path,
    capabilities,
    env,
  }: {
    home: string;
    port?: number;
    path?: string;
    capabilities?: string;
    env?: Record<string, string>;
  },
) {
  const onPort = port ?? (await freePort());
  const child = Bun.spawn(
    [
      cli,
      "serve",
      "--port",
      String(onPort),
      ...(capabilities ? ["--capabilities", capabilities] : []),
    ],
    {
      env: { HOME: home, ...(path && { PATH: path }), ...env },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  let output = "";
  const read = async (stream: ReadableStream<Uint8Array>) => {
    for await (const chunk of stream) output += Buffer.from(chunk).toString();
  };
  void read(child.stdout);
  void read(child.stderr);

  async function waitFor(text: string, ms = 10_000) {
    const deadline = Date.now() + ms;
    while (!output.includes(text)) {
      if (Date.now() > deadline) throw new Error(`No "${text}" in: ${output}`);
      await Bun.sleep(20);
    }
  }
  await waitFor("Listening on");
  return {
    port: onPort,
    waitFor,
    exited: child.exited,
    /** Everything it printed. */
    output: () => output,
    async stop() {
      child.kill();
      await child.exited;
    },
  };
}
