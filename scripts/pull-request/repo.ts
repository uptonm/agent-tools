/**
 * The checkout that the command is called in. The command itself may be from
 * another one, for a branch that doesn't have it yet.
 */
export const REPO = Bun.spawnSync(["git", "rev-parse", "--show-toplevel"])
  .stdout.toString()
  .trim();

export const GITHUB = "https://github.com/uptonm/agent-tools";

/** Runs something there, and returns what it prints. Throws what it says when it fails. */
export async function ask(argv: string[], input = ""): Promise<string> {
  const child = Bun.spawn(argv, {
    cwd: REPO,
    stdin: Buffer.from(input),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code === 0) return out.trim();
  throw new Error(`${argv.slice(0, 2).join(" ")}: ${(error || out).trim()}`);
}

export const git = (...argv: string[]) => ask(["git", ...argv]);
