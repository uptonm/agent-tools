import { mkdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { failedWith, type Place, runHeavy } from "../runs";
import { CACHE, checkOut, contentOf } from "../versions";
import { countIn, type Ran } from "./count";
import { joinRuns, type Lines, linesOf } from "./lines";

/** Runs all tests of a commit on code that counts, and keeps the result. */

export interface Measured {
  /** By file. */
  lines: Record<string, Lines>;
  tests: number;
  /** The names of those that only fail on code that counts, such as a test that reads the code itself. */
  notCounted: string[];
  /** Those that really fail. */
  failed: string[];
}

/** As many as in CI. Each needs a folder of its own, because it builds the site there. */
const PARTS = [1, 2, 3, 4];
/** Counts up when the numbers of this version and an older one can't be compared. */
const VERSION = 2;
/** The tests of one folder, written down as they go. */
export const TEST = [
  ...["bun", "test", "--isolate", "--timeout=60000"],
  `--preload=${join(import.meta.dir, "save-each.ts")}`,
];

export async function measure(commit: string, place: Place): Promise<Measured> {
  const content = await contentOf(commit);
  const file = join(CACHE, `coverage-${VERSION}`, `${content}.json`);
  const kept = Bun.file(file);
  if (await kept.exists()) return kept.json();
  const out = join(place.work, "counting", commit);
  const ran = join(out, "ran");
  const parts = await Promise.all(
    PARTS.map((part) => runPart(commit, part, { ...place, out, ran })),
  );
  const runs = await Promise.all(
    [...new Bun.Glob("*.json").scanSync(ran)].map(
      (file): Promise<Ran> => Bun.file(join(ran, file)).json(),
    ),
  );
  const all = joinRuns(runs);
  const suspects = parts.flatMap(({ failed }) => failed);
  const failed = await runAgain(commit, suspects, { ...place, out });
  const measured: Measured = {
    lines: Object.fromEntries(
      Object.entries(parts[0]?.files ?? {}).map(([path, { text, map }]) => [
        path,
        linesOf(text, map, all.get(path) ?? new Set()),
      ]),
    ),
    tests: parts.reduce((sum, { tests }) => sum + tests, 0),
    notCounted: suspects
      .map(({ name }) => name)
      .filter((name) => !failed.includes(name)),
    failed,
  };
  // The next run may have more luck.
  if (failed.length > 0) return measured;
  // In two steps, because another run may read it at the same time.
  const made = join(out, "measured.json");
  await Bun.write(made, JSON.stringify(measured));
  await mkdir(dirname(file), { recursive: true });
  await rename(made, file);
  return measured;
}

interface Failed {
  file: string;
  name: string;
}

/** What failed, by file. Bun names a file once, above everything about it. */
export function failedIn(log: string): Failed[] {
  const failed: Failed[] = [];
  let file = "";
  for (const line of log.split("\n")) {
    file = line.match(/^(\S+\.test\.tsx?):$/)?.[1] ?? file;
    const name = line.match(/^\(fail\) (.+?)(?: \[[\d.]+m?s\])?$/)?.[1];
    if (name) failed.push({ file, name });
  }
  return failed;
}

async function runTests(
  argv: string[],
  { log, ...place }: Place & { log: string; cwd: string },
): Promise<{ tests: number; failed: Failed[] }> {
  await runHeavy([...TEST, ...argv], { ...place, log });
  const text = await Bun.file(log).text();
  // A failed test is part of the result. Tests that never came to their end aren't.
  const tests = text.match(/^Ran (\d+) tests? across/m)?.[1];
  if (!tests) throw await failedWith(log);
  return { tests: Number(tests), failed: failedIn(text) };
}

async function runPart(
  commit: string,
  part: number,
  { out, ran, ...place }: Place & { out: string; ran: string },
) {
  const cwd = join(out, `part-${part}`);
  await checkOut(commit, cwd);
  const files = await countIn(cwd, ran);
  const timings = "tests/timings.json";
  const isTimed = await Bun.file(join(cwd, timings)).exists();
  const result = await runTests(
    [
      `--shard=${part}/${PARTS.length}`,
      ...(isTimed ? [`--timings=${timings}`] : []),
    ],
    { ...place, cwd, log: join(out, `part-${part}.log`) },
  );
  await rm(cwd, { recursive: true });
  return { ...result, files };
}

/** Counting changes the code, and some tests read it. So these run again on the code as it is. Returns what still fails. */
async function runAgain(
  commit: string,
  suspects: Failed[],
  { out, ...place }: Place & { out: string },
): Promise<string[]> {
  if (suspects.length === 0) return [];
  const cwd = join(out, "again");
  await checkOut(commit, cwd);
  // `-t` knows a test in a group by both names, without what stands between them here.
  const names = suspects.map(({ name }) =>
    name.replaceAll(" > ", " ").replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  const { tests, failed } = await runTests(
    [
      ...new Set(suspects.map(({ file }) => file)),
      `--test-name-pattern=^(${names.join("|")})$`,
    ],
    { ...place, cwd, log: join(out, "again.log") },
  );
  if (tests < suspects.length) {
    throw new Error(`${join(out, "again.log")} doesn't have all the tests.`);
  }
  await rm(cwd, { recursive: true });
  return failed.map(({ name }) => name);
}
