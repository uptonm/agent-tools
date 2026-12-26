import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ToolError } from "./errors";

export interface ProgramResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Runs a program on this machine, without a shell. Only for tools that run
 * inside the CLI. A failing exit code is a result, not an error.
 */
export async function runProgram(
  program: string,
  args: string[],
  options: {
    install: string;
    stdin?: string;
    timeoutSeconds?: number;
    /** Some binaries need regular files to write their output under Bun. */
    captureInFiles?: boolean;
  },
): Promise<ProgramResult> {
  const { install, stdin = "", timeoutSeconds = 30, captureInFiles } = options;
  if (!Bun.which(program)) {
    throw new ToolError("not_found", `${program} isn't installed. ${install}`);
  }
  const directory = captureInFiles
    ? await mkdtemp(join(tmpdir(), "agent-tools-program-"))
    : undefined;
  const out = directory && Bun.file(join(directory, "out"));
  const err = directory && Bun.file(join(directory, "err"));
  const readPipe = (stream: ReadableStream | number) =>
    new Response(typeof stream === "number" ? null : stream).text();
  try {
    const child = Bun.spawn([program, ...args], {
      stdin: Buffer.from(stdin),
      stdout: out || "pipe",
      stderr: err || "pipe",
      timeout: timeoutSeconds * 1_000,
      killSignal: "SIGKILL",
    });
    const output =
      out && err
        ? child.exited.then(() => Promise.all([out.text(), err.text()]))
        : Promise.all([readPipe(child.stdout), readPipe(child.stderr)]);
    const [exitCode, [stdout, stderr]] = await Promise.all([
      child.exited,
      output,
    ]);
    if (child.signalCode) {
      throw new ToolError(
        "upstream",
        `${program} was stopped. It gets ${timeoutSeconds} seconds.`,
      );
    }
    return { exitCode, stdout, stderr };
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}
