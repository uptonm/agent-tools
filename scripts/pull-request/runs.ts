import { mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import type { Printed } from "./output/run";
import type { Shot } from "./pictures/shot";
import { checkOut, type Versions } from "./versions";

/** Runs both versions, each in a process of its own and without a network. */

export interface Shown {
  shots: Shot[];
  printed: Printed;
  /** What didn't work while it ran. */
  problems: string[];
}

/** Where and when to do heavy work. */
export interface Place {
  /** This run's folder. */
  work: string;
  /** A command that waits for its turn, for a machine that others work on too. */
  queue: string[];
}

/**
 * Only this machine's own addresses exist in there, so nothing can reach an
 * account or a device. Its name is made up too, because the site shows it.
 */
const OFFLINE = [
  ...["bwrap", "--dev-bind", "/", "/", "--unshare-net"],
  ...["--unshare-uts", "--hostname", "little-server"],
];
const SAMPLE = join(import.meta.dir, "sample/run.ts");

/** Runs something heavy, and returns its exit code. */
export async function runHeavy(
  argv: string[],
  { log, work, queue, cwd = "." }: Place & { log: string; cwd?: string },
): Promise<number> {
  // /tmp is in memory on some machines, and too small for this.
  const temporary = join(work, "tmp");
  await mkdir(temporary, { recursive: true });
  // Opened once, or what it prints and its errors would write over each other.
  const file = await open(log, "w");
  const child = Bun.spawn(
    [...queue, "env", `TMPDIR=${temporary}`, ...OFFLINE, ...argv],
    { cwd, stdin: "ignore", stdout: file.fd, stderr: file.fd },
  );
  const code = await child.exited;
  await file.close();
  return code;
}

/** The end of a log says what went wrong. */
export async function failedWith(log: string) {
  const end = (await Bun.file(log).text()).trim().split("\n").slice(-15);
  return new Error(`This failed, and ${log} has it all:\n${end.join("\n")}`);
}

async function show(commit: string, { work, queue }: Place): Promise<Shown> {
  const out = join(work, "shown", commit);
  const folder = join(work, "versions", commit);
  await mkdir(out, { recursive: true });
  await checkOut(commit, folder);
  const log = join(out, "log");
  const code = await runHeavy(["bun", SAMPLE, folder, out], {
    ...{ log, work, queue },
  });
  if (code !== 0) throw await failedWith(log);
  return Bun.file(join(out, "shown.json")).json();
}

export async function showBoth({ before, after }: Versions, place: Place) {
  const [old, now] = await Promise.all([
    show(before, place),
    show(after, place),
  ]);
  return { before: old, after: now };
}
