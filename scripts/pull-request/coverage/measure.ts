import { mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { failedWith, type Place, runHeavy } from "../runs";
import { CACHE, checkOut, contentOf } from "../versions";
import { type Counted, countIn, type Ran } from "./count";
import { joinRuns, type Lines, linesOf } from "./lines";

/** Runs all tests of a commit on code that counts, and keeps the result. */

export interface Measured {
  /** By file. */
  lines: Record<string, Lines>;
  tests: number;
  /** The names of those that failed. Most only do because of the counting. */
  failed: string[];
}

/** As many as in CI. Each needs a folder of its own, because it builds the site there. */
const PARTS = [1, 2, 3, 4];
/** Counts up when the numbers of this version and an older one can't be compared. */
const VERSION = 1;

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
  const measured: Measured = {
    lines: Object.fromEntries(
      Object.entries(parts[0]?.files ?? {}).map(([path, { text, map }]) => [
        path,
        linesOf(text, map, all.get(path) ?? new Set()),
      ]),
    ),
    tests: parts.reduce((sum, { tests }) => sum + tests, 0),
    failed: parts.flatMap(({ failed }) => failed),
  };
  // In two steps, because another run may read it at the same time.
  const made = join(out, "measured.json");
  await Bun.write(made, JSON.stringify(measured));
  await mkdir(dirname(file), { recursive: true });
  await rename(made, file);
  return measured;
}

async function runPart(
  commit: string,
  part: number,
  { out, ran, ...place }: Place & { out: string; ran: string },
): Promise<{
  files: Record<string, Counted>;
  tests: number;
  failed: string[];
}> {
  const folder = join(out, `part-${part}`);
  await mkdir(folder, { recursive: true });
  await checkOut(commit, folder);
  const files = await countIn(folder, ran);
  const timings = "tests/timings.json";
  const isTimed = await Bun.file(join(folder, timings)).exists();
  const log = join(out, `part-${part}.log`);
  await runHeavy(
    [
      ...["bun", "test", "--isolate", "--timeout=60000"],
      `--shard=${part}/${PARTS.length}`,
      ...(isTimed ? [`--timings=${timings}`] : []),
    ],
    { ...place, log, cwd: folder },
  );
  const text = await Bun.file(log).text();
  // A failed test is part of the result. Tests that never came to their end aren't.
  const tests = text.match(/^Ran (\d+) tests? across/m)?.[1];
  if (!tests) throw await failedWith(log);
  return {
    files,
    tests: Number(tests),
    failed: Array.from(
      text.matchAll(/^\(fail\) (.+?)(?: \[[\d.]+m?s\])?$/gm),
      ([, name = ""]) => name,
    ),
  };
}
