import { exists, mkdir, open, rename } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Printed } from "./output/run";
import type { Shot } from "./pictures/shot";
import { CACHE, checkOut, contentOf, type Versions } from "./versions";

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
  if (!(await exists(kept))) {
    const out = join(work, "shown", commit);
    const folder = join(work, "versions", commit);
    await mkdir(out, { recursive: true });
    await checkOut(commit, folder);
    const log = join(out, "log");
    const code = await runHeavy(["bun", SAMPLE, folder, out], {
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
