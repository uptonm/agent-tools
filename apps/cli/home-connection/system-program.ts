import { ToolError } from "@agent-tools/internal";

/** Nothing of the user's: root runs these too. */
const ENV = {
  PATH: "/usr/sbin:/usr/bin:/sbin:/bin",
  HOME: "/",
  LC_ALL: "C.UTF-8",
  // No package may stop to ask something, or restart services.
  DEBIAN_FRONTEND: "noninteractive",
  NEEDRESTART_SUSPEND: "1",
};

/** The end of what a program said. The reason comes last. */
const lastLines = (text: string) =>
  text.trim().split("\n").slice(-5).join("\n");

/**
 * Runs a program of the system, by its full path, and returns its exit code and
 * what it printed. `interrupt` is for one that can be stopped halfway.
 */
export async function trySystem(
  program: `/${string}`,
  args: string[],
  interrupt?: AbortSignal,
) {
  let child: ReturnType<typeof start>;
  const start = () =>
    Bun.spawn([program, ...args], {
      cwd: "/",
      env: ENV,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      // A ctrl-c at the terminal is for us, and not for this.
      detached: true,
      ...(interrupt && { signal: interrupt, killSignal: "SIGINT" }),
    });
  try {
    child = start();
  } catch (cause) {
    throw new ToolError("not_found", `${program} can't be started.`, { cause });
  }
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { exitCode: await child.exited, stdout: stdout.trim(), stderr };
}

/** The same, for a program that has to succeed. */
export async function runSystem(
  program: `/${string}`,
  args: string[],
  interrupt?: AbortSignal,
): Promise<string> {
  const { exitCode, stdout, stderr } = await trySystem(
    program,
    args,
    interrupt,
  );
  if (exitCode === 0) return stdout;
  throw new ToolError(
    "internal",
    `${program} failed (${exitCode}):\n${lastLines(stderr || stdout)}`,
  );
}
