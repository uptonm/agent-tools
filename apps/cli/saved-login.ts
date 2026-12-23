import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";

const FILE = join(homedir(), ".config", "agent-tools", "login.json");

export const SIGNED_OUT = "This machine is signed out. Run: agent-tools login";

const savedLoginSchema = z.object({ app: z.url(), token: z.string() });

/** All a machine keeps: which hosted app it uses, and its own token. */
export type SavedLogin = z.output<typeof savedLoginSchema>;

export async function readLogin(): Promise<SavedLogin | undefined> {
  const text = await readFile(FILE, "utf8").catch((error) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  return text === undefined
    ? undefined
    : savedLoginSchema.parse(JSON.parse(text));
}

export async function saveLogin(login: SavedLogin): Promise<void> {
  await mkdir(dirname(FILE), { recursive: true, mode: 0o700 });
  await writeFile(FILE, JSON.stringify(login), { mode: 0o600 });
  // The mode above only applies to a new file.
  await chmod(FILE, 0o600);
}
