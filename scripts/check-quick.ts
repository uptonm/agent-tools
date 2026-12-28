import { $ } from "bun";

/**
 * `bun run check:quick`: the tests that a change can reach, without the files
 * that take long. GitHub runs all of them on the pull request. Nearly all
 * code hangs together through the database, so without that limit it would be
 * most of the tests for every change.
 */
// Keep the extra work on the full shard small even for a shared import.
const ci = process.argv[2] === "--ci";
const LONG_MS = ci ? 1_000 : 30_000;

const { files }: { files: Record<string, number> } =
  await Bun.file("tests/timings.json").json();

const base = ci
  ? process.argv[3]
  : (await $`git merge-base origin/main HEAD`.text()).trim();
if (!base) throw new Error("Missing comparison commit");
const changed = ci
  ? []
  : (await $`git diff --name-only ${base}`.text()).split("\n");
// Locally, one that you changed yourself runs, however long it takes.
const long = Object.keys(files).filter(
  (file) => (files[file] ?? 0) > LONG_MS && !changed.includes(file),
);

console.log(
  ci
    ? `Early tests affected since ${base}, excluding ${long.length} slower files. All files still run in the matrix.`
    : `Without the ${long.length} test files that take over half a minute. GitHub runs them. If one is about what you changed, run it too.`,
);
const tests = Bun.spawn(
  [
    ...["bun", "test", "--isolate", "--timeout=30000", `--changed=${base}`],
    ...(ci ? ["--pass-with-no-tests"] : []),
    ...long.map((file) => `--path-ignore-patterns=${file}`),
  ],
  { stdio: ["inherit", "inherit", "inherit"] },
);
process.exit(await tests.exited);
