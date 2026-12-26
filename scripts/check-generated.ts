import { join } from "node:path";

export function checkGenerated(repo: string) {
  const tracked = Bun.spawnSync(
    [
      "git",
      "ls-files",
      "-z",
      "--",
      ":(glob)packages/catalog/*.generated.*",
      ":(glob)packages/internal/key-store/services.generated.*",
      ":(glob)packages/*/api/calls.json",
      ":(glob)packages/*/api/odd-reads.json",
    ],
    { cwd: repo },
  );
  if (tracked.exitCode !== 0) throw new Error(tracked.stderr.toString().trim());
  const paths = tracked.stdout.toString().split("\0").filter(Boolean);
  if (paths.length) {
    throw new Error(`Generated files are tracked by Git:\n${paths.join("\n")}`);
  }
}

if (import.meta.main) checkGenerated(join(import.meta.dir, ".."));
