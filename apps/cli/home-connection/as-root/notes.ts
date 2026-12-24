import { randomUUID } from "node:crypto";
import { mkdir, open, rename, rm, rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { RECORD_FILE } from "../names";
import { checksumOf, ownerOf, type Record, readRecord } from "../record";

/** Writes a file that everyone may read, in one step. Only for folders that belong to root. */
async function write(path: string, bytes: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o755 });
  const next = join(dirname(path), `.agent-tools-${randomUUID()}`);
  try {
    {
      await using file = await open(next, "wx", 0o644);
      await file.writeFile(bytes);
      // Or a power cut could leave an empty file behind the name.
      await file.sync();
    }
    await rename(next, path);
  } finally {
    await rm(next, { force: true });
  }
}

/** Adds to the list of what `install` made. Always before it's made. */
export async function note(changes: Partial<Record>): Promise<void> {
  const before = (await readRecord()) ?? { files: {}, cloudflared: false };
  const files = { ...before.files, ...changes.files };
  const after = { ...before, ...changes, files };
  await write(RECORD_FILE, `${JSON.stringify(after, null, 2)}\n`);
}

/** Notes a file and writes it. */
export async function makeFile(
  path: string,
  bytes: string | Uint8Array,
): Promise<void> {
  await note({ files: { [path]: [checksumOf(bytes)] } });
  await write(path, bytes);
}

/** Before root replaces a file that `install` made with a newer release. Does nothing for any other file. */
export async function noteUpgrade(path: string, next: string): Promise<void> {
  const record = await readRecord();
  if ((await ownerOf(path, record)) !== "ours") return;
  // Both, so that it stays ours wherever the upgrade stops.
  await note({ files: { [path]: [...(record?.files[path] ?? []), next] } });
}

/** After `uninstall`. The folder stays if somebody put something else in it. */
export async function forgetAll(): Promise<void> {
  await rm(RECORD_FILE, { force: true });
  await rmdir(dirname(RECORD_FILE)).catch(() => {});
}
