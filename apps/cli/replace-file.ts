import { createHash, randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { chmod, chown, open, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { ToolError } from "@agent-tools/internal";

const TRIAL_MS = 30_000;

/** What the name of a file starts with that isn't done yet. */
export const COPY_PREFIX = ".agent-tools-";

/** For a file that isn't there yet, as root makes one. */
const NEW_FILE = { uid: 0, gid: 0, mode: 0o755 };

/**
 * Puts a release of the CLI where `file` is. Writes it next to the old one,
 * checks it, and only then swaps them in one step. Until then, the old one stays
 * as it is.
 */
export async function replaceFile(
  file: string,
  {
    release,
    sha256,
    read,
    prepare,
  }: {
    release: number;
    sha256: string;
    read: () => AsyncIterable<Uint8Array>;
    /** Hears the path of the new file before it's there: a power cut could leave it behind. */
    prepare: (next: string) => Promise<void>;
  },
): Promise<void> {
  const next = join(dirname(file), `${COPY_PREFIX}${randomUUID()}`);
  const clean = () => rmSync(next, { force: true });
  const stop = () => process.exit(1);
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  process.once("exit", clean);
  // Not `once`: a second one at the same moment would leave the new file behind.
  for (const signal of signals) process.on(signal, stop);
  try {
    await prepare(next);
    if ((await save(read(), next)) !== sha256) {
      throw new ToolError(
        "upstream",
        "The download doesn't match its checksum, so nothing was changed. Try again.",
      );
    }
    const old = await stat(file).catch((error) => {
      if (error.code === "ENOENT") return NEW_FILE;
      throw error;
    });
    // As root, so that the file stays its owner's.
    if (process.getuid?.() === 0) await chown(next, old.uid, old.gid);
    await chmod(next, old.mode & 0o777);
    await checkStarts(next, release);
    await rename(next, file);
  } catch (cause) {
    if (cause instanceof ToolError) throw cause;
    const why = cause instanceof Error ? cause.message : String(cause);
    throw new ToolError("internal", `Nothing was changed: ${why}`, { cause });
  } finally {
    await rm(next, { force: true });
    process.off("exit", clean);
    for (const signal of signals) process.off(signal, stop);
  }
}

/** Saves the bytes and returns their checksum. */
async function save(
  bytes: AsyncIterable<Uint8Array>,
  path: string,
): Promise<string> {
  const hash = createHash("sha256");
  await using file = await open(path, "wx", 0o600);
  for await (const chunk of bytes) {
    hash.update(chunk);
    await file.writeFile(chunk);
  }
  // Or a power cut could leave an empty file behind the new name.
  await file.sync();
  return hash.digest("hex");
}

/** A file that can't start here would be worse than an old one. */
async function checkStarts(file: string, release: number): Promise<void> {
  const child = Bun.spawn([file, "version"], {
    cwd: "/",
    // Without a login, it only says its name.
    env: { HOME: "/nonexistent" },
    stdout: "pipe",
    stderr: "ignore",
    timeout: TRIAL_MS,
  });
  const [name] = (await new Response(child.stdout).text()).split("\n");
  if (name === `v${release}`) return;
  throw new ToolError(
    "internal",
    `v${release} doesn't start on this machine, so nothing was changed.`,
  );
}
