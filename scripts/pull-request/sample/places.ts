import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

interface Preview {
  folder: string;
  branch: string;
  state: string;
  since: string;
  address?: string;
}

const BUSY = 75;

function lock(path: string, wait = false) {
  const fd = openSync(path, "a");
  try {
    // The inherited descriptor keeps the kernel lock here after flock exits.
    const { exitCode, stderr } = Bun.spawnSync(
      ["flock", ...(wait ? [] : ["-n"]), "-E", String(BUSY), "0"],
      { stdin: fd, stderr: "pipe" },
    );
    if (exitCode === 0) return fd;
    if (exitCode !== BUSY) throw new Error(stderr.toString().trim());
  } catch (error) {
    closeSync(fd);
    throw error;
  }
  closeSync(fd);
}

function read(path: string): string {
  try {
    const { folder, branch, state, since, address }: Preview = JSON.parse(
      readFileSync(path, "utf8"),
    );
    return `  ${folder} (${branch}), showing "${state}" since ${since}\n  ${address ?? "Starting. Its address isn't ready yet."}`;
  } catch {
    return "  The preview's details are unavailable.";
  }
}

/** Takes a place until release or until this process exits. */
export function takePlace(
  cache: string,
  preview: Omit<Preview, "address" | "since">,
  places = 2,
) {
  mkdirSync(cache, { recursive: true });
  // Publish the new holder before a competing starter can read the old one.
  // This lock covers just the search and initial write, even during startup.
  const report = lock(join(cache, "report.lock"), true);
  if (report === undefined) throw new Error("Could not lock the preview list.");
  try {
    const held: string[] = [];
    for (let place = 1; place <= places; place++) {
      const file = join(cache, String(place));
      const fd = lock(`${file}.lock`);
      if (fd === undefined) {
        held.push(read(file));
        continue;
      }

      const holder = { ...preview, since: new Date().toISOString() };
      const save = (address?: string) => {
        writeFileSync(`${file}.new`, JSON.stringify({ ...holder, address }));
        renameSync(`${file}.new`, file);
      };
      try {
        save();
        return {
          ready: (address: string) => save(address),
          release: () => closeSync(fd),
        };
      } catch (error) {
        closeSync(fd);
        throw error;
      }
    }
    throw new Error(
      `All live preview places are taken.\n\n${held.join("\n\n")}\n\nYou can open one of these previews or stop one with Ctrl+C where it's running.`,
    );
  } finally {
    closeSync(report);
  }
}
