import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { ToolError } from "@agent-tools/internal";
import { runProgram } from "@agent-tools/internal/program";

const MAX_TEXT = 20_000;

/** What a program said, without colors, and short enough to read. */
export function readable(text: string): string {
  const plain = stripVTControlCharacters(text).trim();
  return plain.length > MAX_TEXT
    ? `${plain.slice(0, MAX_TEXT)}\n... (${plain.length} characters)`
    : plain;
}

export async function git(
  args: string[],
  { trim = true } = {},
): Promise<string> {
  const { exitCode, stdout, stderr } = await runProgram("git", args, {
    install: "Install it from https://git-scm.com.",
  });
  if (exitCode !== 0) throw new ToolError("upstream", readable(stderr));
  return trim ? stdout.trim() : stdout;
}

export async function repoConfigPath() {
  return join(
    resolve(await git(["rev-parse", "--git-common-dir"])),
    ".graphite_repo_config",
  );
}

/** Any gt command sets Graphite up in a repository that doesn't have it, even one that only looks. */
async function requireGraphite(): Promise<void> {
  await access(await repoConfigPath()).catch(() => {
    throw new ToolError(
      "not_found",
      "Graphite isn't set up in this repository. Run `gt init` first.",
    );
  });
}

/**
 * Runs gt in the current folder. It never asks anything, and nothing here
 * passes a force flag. Give a value to a flag as `--flag=value`, so it can't
 * be read as a flag of its own.
 */
export async function gt(args: string[], timeoutSeconds?: number) {
  await requireGraphite();
  return runGt(args, timeoutSeconds);
}

/** The command that sets up Graphite has no existing configuration to check. */
export async function initializeGraphite(trunk: string, reset = false) {
  const { output } = await runGt([
    "init",
    `--trunk=${trunk}`,
    ...(reset ? ["--reset"] : []),
  ]);
  return { output };
}

async function runGt(args: string[], timeoutSeconds?: number) {
  const { exitCode, stdout, stderr } = await runProgram(
    "gt",
    [...args, "--no-interactive"],
    {
      install:
        "Get it from https://graphite.com/docs/install-the-cli, then run `gt auth`.",
      timeoutSeconds,
      // Graphite 1.8.7 drops output on the pipes Bun creates on Linux.
      captureInFiles: process.platform === "linux",
    },
  );
  // A conflict and what to do about it are on stdout.
  const output = readable(`${stdout}\n${stderr}`);
  if (exitCode === 0) return { stdout, output };
  const isMissing = /could not find branch|untracked branch/i.test(output);
  throw new ToolError(isMissing ? "not_found" : "upstream", `gt: ${output}`);
}

/** Runs a gt command that changes something. */
export async function act(args: string[], timeoutSeconds?: number) {
  const { output } = await gt(args, timeoutSeconds);
  return { output };
}

/** Graphite documents these as Git passthroughs. Keep their arguments typed at the tool. */
export async function gitChange(args: string[]) {
  await requireGraphite();
  return { output: readable(await git(args)) };
}

/** Commands that operate on the Graphite CLI installation rather than a stack. */
export async function graphCli(args: string[], timeoutSeconds?: number) {
  const { output } = await runGt(args, timeoutSeconds);
  return { output };
}
