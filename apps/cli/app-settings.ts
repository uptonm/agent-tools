import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import {
  lstat,
  readFile,
  realpath,
  rename,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { SETTING } from "./named-agent";

/**
 * The line in an agent's own app that makes the commands it runs name the
 * agent, so that each uses that agent's sign-in and never the machine's own.
 * The name only narrows which saved sign-in a call may use. The hosted app
 * still goes by the sign-in alone.
 *
 * Which app it is goes by the name that the agent was added with. Nobody has
 * tried either of these with the app itself: docs/setup.md says so, and
 * `agent-tools who` from inside the agent shows whether it works.
 */

/** Claude Code's own settings for this user: https://code.claude.com/docs/en/settings-reference#env */
export const claudeSettingsFile = () =>
  join(homedir(), ".claude", "settings.json");

/** The line as it stands in that file, for showing it before anything is written. */
export const claudeLine = (name: string) =>
  `"env": { "${SETTING}": "${name}" }`;

/** Codex's own settings: https://developers.openai.com/codex/config-advanced#shell-environment-policy */
export const codexLines = (name: string) => [
  "[shell_environment_policy]",
  `set = { ${SETTING} = "${name}" }`,
];

/** Which app's settings a name stands for. Undefined for every other name. */
export const appOf = (name: string): "Claude Code" | "Codex" | undefined =>
  name === "claude-code"
    ? "Claude Code"
    : name === "codex"
      ? "Codex"
      : undefined;

/** No settings file is this long. One that is stays as it is. */
const MOST_BYTES = 1024 * 1024;

export type Added =
  /** The line is in the file now, and the rest of it is as it was. */
  | { result: "added"; file: string }
  /** It was there already, with this name. Nothing was written. */
  | { result: "there"; file: string }
  /** The file names another agent. Nothing was written. */
  | { result: "another"; file: string; names: string }
  /** Nothing was written: there's no such folder, the file isn't what it should be, or it can't be written. */
  | { result: "left"; file: string; why: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const codeOf = (error: unknown) =>
  error instanceof Error && "code" in error ? String(error.code) : "unknown";

/** What adding the line would do, and what to write if it's to be added. */
type Plan =
  | Exclude<Added, { result: "added" }>
  | { result: "add"; file: string; text: string; mode: number };

/** Reads the file, and changes nothing. */
async function plan(name: string, shown: string): Promise<Plan> {
  const left = (why: string): Plan => ({ result: "left", file: shown, why });
  try {
    // Where Claude Code keeps its settings. Without it, it isn't set up for this user.
    const folder = await stat(dirname(shown)).catch(() => undefined);
    if (!folder?.isDirectory()) return left("Claude Code has no settings here");
    const link = await lstat(shown).catch(() => undefined);
    const file = await realpath(shown).catch((error) => {
      if (codeOf(error) === "ENOENT" && !link) return shown;
      throw error;
    });
    const before = await stat(file).catch(() => undefined);
    if (before && !before.isFile()) return left("it isn't a file");
    if (before && before.size > MOST_BYTES) return left("it's too long");
    const text = before ? await readFile(file, "utf8") : "{}";
    let settings: unknown;
    try {
      settings = JSON.parse(text.trim() === "" ? "{}" : text);
    } catch {
      return left("it isn't valid JSON");
    }
    if (!isRecord(settings)) return left("it isn't a list of settings");
    const { env = {} } = settings;
    if (!isRecord(env)) return left('its "env" isn\'t a list of values');
    const now = env[SETTING];
    if (now === name) return { result: "there", file: shown };
    if (now !== undefined) {
      return { result: "another", file: shown, names: String(now) };
    }
    const next = { ...settings, env: { ...env, [SETTING]: name } };
    return {
      result: "add",
      file,
      text: `${JSON.stringify(next, null, 2)}\n`,
      mode: before ? before.mode & 0o777 : 0o600,
    };
  } catch (error) {
    return left(`it can't be read (${codeOf(error)})`);
  }
}

/**
 * What `addToClaudeSettings` would do now, without doing it: for saying so
 * before the owner is asked. "added" stands for "would be added". The file can
 * change until then, so the real thing looks again.
 */
export async function lookAtClaudeSettings(
  name: string,
  shown = claudeSettingsFile(),
): Promise<Added> {
  const found = await plan(name, shown);
  return found.result === "add" ? { result: "added", file: shown } : found;
}

/**
 * Adds the line to Claude Code's settings, and keeps everything else in the
 * file. A file that's a link is written where the link leads, so it stays a
 * link. A file that isn't valid JSON, or whose `env` isn't a list of values,
 * stays untouched: the caller then prints the line to add by hand.
 */
export async function addToClaudeSettings(
  name: string,
  shown = claudeSettingsFile(),
): Promise<Added> {
  const found = await plan(name, shown);
  if (found.result !== "add") return found;
  // All at once, so the file is never half written.
  const draft = `${found.file}.${randomUUID()}`;
  try {
    await writeFile(draft, found.text, { flag: "wx", mode: found.mode });
    await rename(draft, found.file);
  } catch (error) {
    rmSync(draft, { force: true });
    return {
      result: "left",
      file: shown,
      why: `it can't be changed (${codeOf(error)})`,
    };
  }
  return { result: "added", file: shown };
}
