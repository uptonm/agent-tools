import { createHash } from "node:crypto";
import { constants, open, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { z } from "zod";
import { COPY_PREFIX } from "../replace-file";
import { CLI_FILE, machineName, RECORD_FILE } from "./names";

/**
 * What `install` made on this machine. Each thing is noted before it's made, so
 * that `uninstall` and a second run know it, wherever the first one stopped.
 * Everyone may read it.
 */
const recordSchema = z.object({
  /** The files, with the checksum that each may have. During an upgrade, that's two. */
  files: z.record(z.string(), z.array(z.string())).default({}),
  /** The name of a copy of the CLI, next to it. Usually gone: it's only there when a run was killed. */
  copy: z.string().startsWith(COPY_PREFIX).optional(),
  /** Whether it made the user, and with which ID. */
  user: z.object({ uid: z.int().positive().optional() }).optional(),
  /** Whether it installed the package. */
  cloudflared: z.boolean().default(false),
  /** This machine in the hosted app. Also when the sign-in was there before, under another name. */
  machine: z.object({ id: z.string(), name: z.string() }).optional(),
});
export type Record = z.output<typeof recordSchema>;

/** What the pages call this machine. */
export const nameOnPages = (record: Record | undefined) =>
  record?.machine?.name ?? machineName();

/** Where a copy of the CLI is, if a run was killed before it was done. */
export const copyIn = (record: Record | undefined) =>
  record?.copy && join(dirname(CLI_FILE), basename(record.copy));

/** Undefined when `install` made nothing here. */
export async function readRecord(
  path = RECORD_FILE,
): Promise<Record | undefined> {
  const text = await readFile(path, "utf8").catch((error) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  return text === undefined ? undefined : recordSchema.parse(JSON.parse(text));
}

export const checksumOf = (bytes: string | Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

/**
 * Whose a file is. `ours` is as `install` made it. `changed` was, until somebody
 * changed it. `theirs` was never ours, and neither is a link, whatever it leads to.
 */
export type Owner = "missing" | "ours" | "changed" | "theirs";

export async function ownerOf(
  path: string,
  record: Record | undefined,
): Promise<Owner> {
  const noted = record?.files[path];
  const found = await checksumAt(path);
  if (found === undefined) return "missing";
  if (noted === undefined) return "theirs";
  return noted.includes(found) ? "ours" : "changed";
}

/** Undefined when nothing is there, and empty for anything but a readable file. */
async function checksumAt(path: string): Promise<string | undefined> {
  try {
    const flags = constants.O_RDONLY | constants.O_NOFOLLOW;
    await using file = await open(path, flags | constants.O_NONBLOCK);
    if (!(await file.stat()).isFile()) return "";
    const hash = createHash("sha256");
    for await (const chunk of file.createReadStream({ autoClose: false })) {
      hash.update(chunk);
    }
    return hash.digest("hex");
  } catch (error) {
    const isMissing =
      error instanceof Error && "code" in error && error.code === "ENOENT";
    return isMissing ? undefined : "";
  }
}
