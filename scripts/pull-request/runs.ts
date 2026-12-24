import { existsSync } from "node:fs";
import { exists, mkdir, open, rename } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { Printed } from "./output/run";
import { findBrowser } from "./pictures/browser";
import type { Shot } from "./pictures/shot";
import {
  CACHE,
  checkOut,
  contentOf,
  keepLonger,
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
const sandbox = (work: string) => [
  ...["sh", "-c", 'exec env -i "PATH=$PATH" "$@"', "sh"],
  ...["LANG=C.UTF-8", "TZ=UTC", `HOME=${join(work, "home")}`],
  // /tmp is in memory on some machines, and too small for this.
  `TMPDIR=${join(work, "tmp")}`,
  ...["bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc"],
  ...["--tmpfs", "/tmp", "--bind", work, work],
  ...["--die-with-parent", "--unshare-pid", "--unshare-net"],
  ...["--unshare-uts", "--hostname", "little-server"],
];

/**
 * Ends its whole group once this command isn't there any more, however it
 * ended: then nobody holds the other end of what `cat` reads. So nothing runs
 * on, or waits for a turn that nobody wants.
 */
const ENDS_WITH_US = `exec 3<&0
"$@" 3<&- &
work=$!
(cat <&3 >/dev/null; kill -TERM 0) &
guard=$!
wait $work
code=$?
kill $guard
exit $code`;

/** Starts something that ends with us. */
export const start = (
  argv: string[],
  options: {
    cwd?: string;
    stdio: ["pipe", number | "ignore", number | "ignore"];
  },
) =>
  Bun.spawn(["sh", "-c", ENDS_WITH_US, "sh", ...argv], {
    ...options,
    detached: true,
  });

const SAMPLE = join(import.meta.dir, "sample/run.ts");

/** Runs something heavy, and returns its exit code. */
export async function runHeavy(
  argv: string[],
  { log, work, queue, cwd = work }: Place & { log: string; cwd?: string },
): Promise<number> {
  for (const name of ["home", "tmp"]) {
    await mkdir(join(work, name), { recursive: true });
  }
  // Opened once, or what it prints and its errors would write over each other.
  const file = await open(log, "w");
  const child = start([...queue, ...sandbox(work), ...argv], {
    cwd,
    stdio: ["pipe", file.fd, file.fd],
  });
  const code = await child.exited;
  child.stdin.end();
  await file.close();
  return code;
}

/** The end of a log says what went wrong. */
export async function failedWith(log: string) {
  const end = (await Bun.file(log).text()).trim().split("\n").slice(-15);
  return new Error(`This failed, and ${log} has it all:\n${end.join("\n")}`);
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

async function show(commit: string, { work, queue }: Place): Promise<Shown> {
  // The same for the same code, so it's kept for the next run.
  const content = await contentOf(commit);
  const kept = join(CACHE, `shown-${content}-${await hashOfCode()}`);
  if (await exists(kept)) await keepLonger(kept);
  else {
    const out = join(work, "shown", commit);
    const folder = join(work, "versions", commit);
    await mkdir(out, { recursive: true });
    await checkOut(commit, folder);
    const log = join(out, "log");
    const code = await runHeavy(["bun", SAMPLE, folder, out, findBrowser()], {
      ...{ log, work, queue },
    });
    if (code !== 0) throw await failedWith(log);
    // Fails when another run was faster. Its result is as good.
    await rename(out, kept).catch(async (error) => {
      if (!(await exists(kept))) throw error;
    });
  }
  const shown: Shown = await Bun.file(join(kept, "shown.json")).json();
  // It was written into another folder, and moved since.
  for (const { picture } of shown.shots) {
    if (picture) picture.file = join(kept, "pictures", basename(picture.file));
  }
  return shown;
}

export async function showBoth({ before, after }: Versions, place: Place) {
  const [old, now] = await Promise.all([
    show(before, place),
    show(after, place),
  ]);
  return { before: old, after: now };
}
