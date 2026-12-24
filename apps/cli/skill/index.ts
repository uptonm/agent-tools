import { mkdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { ToolError } from "@agent-tools/internal";
import { readFlags } from "../args";
import text from "./SKILL.md" with { type: "text" };

/** Agents with a folder in the user's home, and where each looks for the user's skills. */
const AGENTS = [
  { name: "Claude Code", folder: ".claude", skills: ".claude/skills" },
  { name: "Codex", folder: ".codex", skills: ".agents/skills" },
].map(({ name, folder, skills }) => ({
  name,
  folder: join(homedir(), folder),
  file: join(homedir(), skills, "agent-tools/SKILL.md"),
}));

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

async function write(file: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text.replace("{{path}}", process.execPath));
}

/** Whether an agent on this machine has the skill. */
export async function hasSkill(): Promise<boolean> {
  const found = await Promise.all(AGENTS.map(({ file }) => exists(file)));
  return found.includes(true);
}

/** Tells the agents on this machine that the CLI exists. Returns which ones. */
export async function installSkill(): Promise<string[]> {
  const told: string[] = [];
  for (const { name, folder, file } of AGENTS) {
    if (!(await exists(folder))) continue;
    await write(file);
    told.push(name);
  }
  return told;
}

/**
 * `agent-tools skill`. With --update it only renews what is there, so that an
 * upgrade doesn't bring back one that the user deleted.
 */
export async function skill(argv: string[]): Promise<void> {
  const { update } = readFlags(argv, { update: { type: "boolean" } });
  if (update) {
    for (const { file } of AGENTS) if (await exists(file)) await write(file);
    return;
  }
  const told = await installSkill();
  if (told.length === 0) {
    throw new ToolError(
      "not_found",
      "Neither Claude Code nor Codex has been used on this machine yet, so there's nobody to tell.",
    );
  }
  console.log(`${told.join(" and ")} can now find agent-tools.`);
}
