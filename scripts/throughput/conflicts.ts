import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** Resolve GitHub's current conflict against these exact local objects. */
export async function conflictCause(base: string, head: string) {
  const unavailable = "GitHub reports a merge conflict (paths unavailable)";
  const local = Bun.spawn(["git", "rev-parse", "--git-path", "objects"], {
    stderr: "ignore",
  });
  const objects = (await new Response(local.stdout).text()).trim();
  if ((await local.exited) !== 0 || !objects) return unavailable;
  const directory = await mkdtemp(join(tmpdir(), "throughput-git-"));
  try {
    const git = Bun.spawn(
      [
        "git",
        "merge-tree",
        "--write-tree",
        "--name-only",
        "--no-messages",
        "-z",
        base,
        head,
      ],
      {
        stderr: "ignore",
        env: {
          GIT_OBJECT_DIRECTORY: directory,
          GIT_ALTERNATE_OBJECT_DIRECTORIES: resolve(objects),
        },
      },
    );
    const raw = await new Response(git.stdout).text();
    if ((await git.exited) !== 1) return unavailable;
    const paths = raw.split("\0").slice(1).filter(Boolean);
    if (!paths.length) return unavailable;
    if (paths.some((path) => path.startsWith("apps/mcp/db/migrations/")))
      return "Database migration";
    if (paths.some((path) => path.startsWith(".github/")))
      return "GitHub workflow or configuration";
    if (paths.some((path) => /(^|\/)(bun\.lock|package\.json)$/.test(path)))
      return "Dependencies";
    return "Shared files";
  } finally {
    await rm(directory, { recursive: true });
  }
}
