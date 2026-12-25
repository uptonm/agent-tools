import { randomUUID } from "node:crypto";
import { constants, rmSync } from "node:fs";
import { mkdir, open, rename } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { agentNameSchema, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { isAgentToken } from "./agent-token";
import { namedAgent } from "./named-agent";

/** Where a user's sign-in is saved, given their home folder. */
export const loginFileIn = (home: string) =>
  join(home, ".config", "agent-tools", "login.json");

/** This user's own. */
export const FILE = loginFileIn(homedir());

const SIGNED_OUT = "This machine is signed out. Run: agent-tools login";

/**
 * What to say when there's no sign-in that works. An agent that's told to run
 * `login` would ask its owner for a sign-in that gives everything, so it's told
 * how an agent gets its own.
 */
export const signedOut = (agent: string | undefined = namedAgent()): string =>
  agent
    ? `${agent} has no sign-in that works on this machine. Run: agent-tools agent add ${agent}. Its owner then has to allow it.`
    : SIGNED_OUT;

const savedLoginSchema = z.object({
  app: z.url(),
  token: z.string(),
  /**
   * Whose the token is, when it's an agent's and not the owner's. Only for what
   * this CLI says and for which sign-in a named call may use. The hosted app
   * decides by the token alone.
   */
  agent: agentNameSchema.optional(),
});

/** All a machine keeps: which hosted app it uses, and its own token. */
export type SavedLogin = z.output<typeof savedLoginSchema>;

/** Such as ENOSPC, for a full disk. */
const codeOf = (error: unknown) =>
  error instanceof Error && "code" in error ? String(error.code) : "unknown";

/**
 * Whether a saved sign-in is that agent's own. The name in the file isn't
 * enough: the token has to be an agent's too. So a file that has an agent's
 * name next to the owner's token, however it got there, is nobody's.
 */
export const isSignInOf = (saved: SavedLogin, agent: string): boolean =>
  saved.agent === agent && isAgentToken(saved.token);

/**
 * The sign-in for this call. A call that names an agent gets that agent's own,
 * or ends here. It never gets another one that's saved on this machine, such as
 * the owner's: a missing or broken sign-in must not turn into a stronger one.
 */
export async function readLogin(): Promise<SavedLogin | undefined> {
  const named = namedAgent();
  if (!named) return readSaved();
  // One that can't be read is as good as none.
  const saved = await readSaved().catch(() => undefined);
  if (saved && isSignInOf(saved, named)) return saved;
  throw new ToolError("signed_out", signedOut(named));
}

/** A sign-in is a few hundred bytes. A file with more than this in it isn't one. */
const MOST_BYTES = 4096;

/**
 * The text of a file that could be a sign-in, or "" when it can't be one. The
 * file may be a stranger's, in another home: so this never waits for a pipe
 * that nobody writes to, and never reads more than a sign-in is long.
 */
async function textOf(file: string): Promise<string> {
  // Without NONBLOCK, opening a named pipe waits until somebody writes to it.
  const flags = constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY;
  const handle = await open(file, flags);
  try {
    if (!(await handle.stat()).isFile()) return "";
    const most = MOST_BYTES + 1;
    const { bytesRead, buffer } = await handle.read(
      Buffer.alloc(most),
      0,
      most,
      0,
    );
    return bytesRead > MOST_BYTES ? "" : buffer.toString("utf8", 0, bytesRead);
  } finally {
    await handle.close();
  }
}

/** What's saved, whoever's it is. Undefined when there is none, or when what's in the file isn't one. */
export async function readSaved(file = FILE): Promise<SavedLogin | undefined> {
  const text = await textOf(file).catch((cause) => {
    if (codeOf(cause) === "ENOENT") return "";
    throw new ToolError("internal", `Can't open ${file} (${codeOf(cause)}).`, {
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
