import { existsSync } from "node:fs";
import { exists, mkdir, rename } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { linkPostgres } from "../../tests/link-postgres";
import type { Printed } from "./output/run";
import { findBrowser } from "./pictures/browser";
import { NO_PAGE, type Shot } from "./pictures/shot";
import { failedWith, runLogged } from "./processes";
import {
  CACHE,
  checkOut,
  contentOf,
  keepLonger,
  skipTypes,
  type Versions,
} from "./versions";

/** Runs both versions, each in a process of its own and without a network. */

export interface Shown {
  shots: Shot[];
  printed: Printed;
  /** What didn't work while it ran. */
  problems: string[];
  /** Tables and columns that the made-up data has something for, and this version doesn't have. */
  unfit: string[];
}

/** Where and when to do heavy work. */
export interface Place {
  /** This run's folder. Nothing outside of it can be changed from there. */
  work: string;
  /** A command that waits for its turn. */
  queue: string[];
}

/** Says whose turn it is on a machine that several agents work on. */
const TURNS = join(homedir(), ".cache/att/heavy");

/** Heavy work always waits for its turn, one thing at a time for each run of the command. */
export function findQueue(work: string, chosen?: string): string[] {
  const all = chosen
    ? chosen.split(" ")
    : existsSync(TURNS)
      ? [TURNS]
      : ["flock", join(CACHE, "turn")];
  return ["flock", join(work, "turn"), ...all];
}

/**
 * Nothing of this machine's environment is in there, so nothing of it can get
 * into a page. Only its own addresses exist, so nothing can reach an account or
 * a device. Its name is made up too, because the site shows it.
 */
export async function sandbox(
  work: string,
  writes: readonly string[] = [],
): Promise<string[]> {
  const [home, tmp] = [join(work, "home"), join(work, "tmp")];
  for (const folder of [home, tmp]) await mkdir(folder, { recursive: true });
  // In a new copy of the repo nobody has made them yet, and in there nobody can.
  await linkPostgres();
  return [
    ...["sh", "-c", 'exec env -i "PATH=$PATH" "$@"', "sh"],
    // /tmp is in memory on some machines, and too small for this.
    ...["LANG=C.UTF-8", "TZ=UTC", `HOME=${home}`, `TMPDIR=${tmp}`],
    ...["bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc"],
    ...["--tmpfs", "/tmp", "--bind", work, work],
    ...writes.flatMap((path) => ["--bind", path, path]),
    ...["--die-with-parent", "--unshare-pid", "--unshare-net"],
    ...["--unshare-uts", "--hostname", "little-server"],
  ];
}

const SAMPLE = join(import.meta.dir, "sample/run.ts");

/** Runs something heavy, and returns its exit code. */
export async function runHeavy(
  argv: string[],
  { log, work, queue, cwd = work }: Place & { log: string; cwd?: string },
): Promise<number> {
  return runLogged([...queue, ...(await sandbox(work)), ...argv], { log, cwd });
}

/** What makes the pictures: this command, its data, and the names of the connectors. */
async function hashOfCode() {
  const root = join(import.meta.dir, "../..");
  const code = new Bun.Glob("{packages,scripts,tests}/**/*.ts");
  const files = [...code.scanSync(root)].filter(
    (file) => !file.includes("node_modules"),
  );
  const hash = new Bun.CryptoHasher("sha256");
  for (const file of files.sort()) {
    hash.update(`${file}\n${await Bun.file(join(root, file)).text()}\n`);
  }
  return hash.digest("hex").slice(0, 16);
}

/**
 * Is there nothing in it that may only have gone wrong this once? A page that
 * the version before doesn't have is as it should be.
 */
export const isWhole = (
  { shots, problems }: Shown,
  { isNew }: { isNew: boolean },
): boolean =>
  problems.length === 0 &&
  shots.every(({ missing }) => !missing || (!isNew && missing === NO_PAGE));

async function readShown(folder: string): Promise<Shown> {
  const shown: Shown = await Bun.file(join(folder, "shown.json")).json();
  // It may have been written into another folder, and moved since.
  for (const { picture } of shown.shots) {
    if (picture)
      picture.file = join(folder, "pictures", basename(picture.file));
  }
  return shown;
}

async function show(
  commit: string,
  { work, queue }: Place,
  version: { isNew: boolean },
): Promise<Shown> {
  // The same for the same code, so it's kept for the next run.
  const content = await contentOf(commit);
  const kept = join(CACHE, `shown-${content}-${await hashOfCode()}`);
  if (await exists(kept)) {
    const shown = await readShown(kept);
    if (isWhole(shown, version)) {
      await keepLonger(kept);
      return shown;
    }
  }
  const out = join(work, "shown", commit);
  const folder = join(work, "versions", commit);
  await mkdir(out, { recursive: true });
  await checkOut(commit, folder);
  await skipTypes(folder);
  const log = join(out, "log");
  const code = await runHeavy(["bun", SAMPLE, folder, out, findBrowser()], {
    ...{ log, work, queue },
  });
  if (code !== 0) throw await failedWith(log);
  const shown = await readShown(out);
  // The next run may have more luck.
  if (!isWhole(shown, version) || (await exists(kept))) return shown;
  await rename(out, kept).catch(async (error) => {
    // Another run was faster, and its result is as good.
    if (!(await exists(kept))) throw error;
  });
  return readShown(kept);
}

export async function showBoth({ before, after }: Versions, place: Place) {
  const [old, now] = await Promise.all([
    show(before, place, { isNew: false }),
    show(after, place, { isNew: true }),
  ]);
  return { before: old, after: now };
}
