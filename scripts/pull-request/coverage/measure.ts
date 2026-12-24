import { mkdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { failedWith } from "../processes";
import { type Place, runHeavy } from "../runs";
import { CACHE, checkOut, contentOf, skipTypes } from "../versions";
import { countIn, type Ran } from "./count";
import { joinRuns, type Lines, linesOf } from "./lines";

/** Runs all tests of a commit on code that counts, and keeps the result. */

export interface Measured {
  /** By file. */
  lines: Record<string, Lines>;
  tests: number;
  /** The names of those that only fail on code that counts, such as a test that reads the code itself. */
  notCounted: string[];
  /** What really fails. */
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
  const [suspects, broken] = [
    parts.flatMap(({ failed }) => failed.filter(hasName)),
    parts.flatMap(({ failed }) => failed.filter((each) => !hasName(each))),
  ];
  const failed = [
    ...broken.map(({ file }) => file),
    ...(await runAgain(commit, suspects, { ...place, out })),
  ];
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
  /** Not there when it's about the whole file: it didn't load, or what it does before or after its tests failed. */
  name?: string;
}

/** Instead of a file, for a failure that's only in the numbers at the end. */
const NO_FILE = "something that Bun doesn't name";

const hasName = (each: Failed): each is Required<Failed> =>
  each.name !== undefined;

export interface Result {
  tests: number;
  failed: Failed[];
}

/** What Bun says about a run. Undefined when that didn't come to its end. */
export function readLog(log: string, code: number): Result | undefined {
  const tests = log.match(/^Ran (\d+) tests? across/m)?.[1];
  if (!tests) return undefined;
  // After many tests, Bun has all failures a second time, below this.
  const [once = ""] = log.split(/^\d+ tests? (?:skipped|todo|failed):$/m);
  const failed: Failed[] = [];
  let file = "";
  for (const line of once.split("\n")) {
    // Bun names a file once, above everything about it.
    file = line.match(/^(\S+\.test\.tsx?):$/)?.[1] ?? file;
    const name = line.match(/^\(fail\) (.+?)(?: \[[\d.]+m?s\])?$/)?.[1];
    if (name === "(unnamed)" || line === "# Unhandled error between tests") {
      failed.push({ file });
    } else if (name) failed.push({ file, name });
  }
  const said = Number(log.match(/^ *(\d+) fail$/m)?.[1] ?? 0);
  if (said !== failed.length || (code === 0) !== (failed.length === 0)) {
    failed.push({ file: NO_FILE });
  }
  return { tests: Number(tests), failed };
}

async function runTests(
  argv: string[],
  { log, ...place }: Place & { log: string; cwd: string },
): Promise<Result | undefined> {
  const code = await runHeavy([...TEST, ...argv], { ...place, log });
  return readLog(await Bun.file(log).text(), code);
}

/**
 * Gives whole files that failed a second try, still on code that counts. Often
 * the site only didn't start in time, and all that its tests run would be
 * missing in the number.
 */
async function retryFiles(
  first: Result,
  place: Place & { log: string; cwd: string },
): Promise<Result> {
  const files = new Set(
    first.failed.filter((each) => !hasName(each)).map(({ file }) => file),
  );
  const known = [...files].filter((file) => file !== NO_FILE);
  if (known.length === 0) return first;
  const second = await runTests(
    known.map((file) => `./${file}`),
    place,
  );
  if (!second) return first;
  return {
    // Bun counted each of those as one test.
    tests: first.tests - known.length + second.tests,
    failed: [
      ...first.failed.filter(({ file }) => !known.includes(file)),
      ...second.failed,
    ],
  };
}

async function runPart(
  commit: string,
  part: number,
  { out, ran, ...place }: Place & { out: string; ran: string },
) {
  const cwd = join(out, `part-${part}`);
  await checkOut(commit, cwd);
  await skipTypes(cwd);
  const files = await countIn(cwd, ran);
  const log = join(out, `part-${part}.log`);
  const timings = "tests/timings.json";
  const isTimed = await Bun.file(join(cwd, timings)).exists();
  const first = await runTests(
    [
      `--shard=${part}/${PARTS.length}`,
      ...(isTimed ? [`--timings=${timings}`] : []),
    ],
    { ...place, cwd, log },
  );
  // A failed test is part of the result. Tests that never came to their end aren't.
  if (!first) throw await failedWith(log);
  const second = join(out, `part-${part}.files.log`);
  const result = await retryFiles(first, { ...place, cwd, log: second });
  await rm(cwd, { recursive: true });
  return { ...result, files };
}

/**
 * Counting changes the code, and some tests read it. So their files run again
 * on the code as it is: whole, because a test may need what the ones before it
 * did. Returns what still fails.
 */
async function runAgain(
  commit: string,
  suspects: Required<Failed>[],
  { out, ...place }: Place & { out: string },
): Promise<string[]> {
  if (suspects.length === 0) return [];
  const cwd = join(out, "again");
  await checkOut(commit, cwd);
  const files = new Set(suspects.map(({ file }) => `./${file}`));
  const log = join(out, "again.log");
  const result = await runTests([...files], { ...place, cwd, log });
  await rm(cwd, { recursive: true });
  const stillFails = ({ file, name }: Required<Failed>) =>
    !result ||
    result.failed.some(
      (each) =>
        each.file === NO_FILE ||
        (each.file === file && (each.name ?? name) === name),
    );
  return suspects.filter(stillFails).map(({ name }) => name);
}
