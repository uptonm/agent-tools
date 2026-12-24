import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { mkdir, open, readFile, rename } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";

const FILE = join(homedir(), ".config", "agent-tools", "login.json");

export const SIGNED_OUT = "This machine is signed out. Run: agent-tools login";

const savedLoginSchema = z.object({ app: z.url(), token: z.string() });

/** All a machine keeps: which hosted app it uses, and its own token. */
export type SavedLogin = z.output<typeof savedLoginSchema>;

/** Such as ENOSPC, for a full disk. */
const codeOf = (error: unknown) =>
  error instanceof Error && "code" in error ? String(error.code) : "unknown";

/** Undefined when there is none, or when what's in the file isn't one. */
export async function readLogin(): Promise<SavedLogin | undefined> {
  const text = await readFile(FILE, "utf8").catch((cause) => {
    if (codeOf(cause) === "ENOENT") return "";
    throw new ToolError("internal", `Can't open ${FILE} (${codeOf(cause)}).`, {
      cause,
    });
  });
  try {
    return savedLoginSchema.parse(JSON.parse(text));
  } catch {
    // Cut off, for example. What it says stays unsaid: there may be a token in it.
    return undefined;
  }
}

/**
 * Writes a login to a new file. The saved one stays until `keep` puts the new
 * one in its place, all at once. So a full disk shows before anybody is asked
 * for anything, and no login is ever half written.
 */
export async function prepareLogin(login: SavedLogin) {
  const newFile = `${FILE}.${randomUUID()}`;
  const discard = () => rmSync(newFile, { force: true });
  try {
    await mkdir(dirname(FILE), { recursive: true, mode: 0o700 });
    const file = await open(newFile, "wx", 0o600);
    try {
      await file.writeFile(JSON.stringify(login));
      await file.sync();
    } finally {
      await file.close();
    }
  } catch (cause) {
    try {
      discard();
    } catch {
      // Then there is nothing to remove either.
    }
    throw new ToolError(
      "internal",
      `Can't save a sign-in in ${dirname(FILE)} (${codeOf(cause)}). Nothing has changed.`,
      { cause },
    );
  }
  return { keep: () => rename(newFile, FILE), discard };
}
