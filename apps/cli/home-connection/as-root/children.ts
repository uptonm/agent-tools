import { ToolError } from "@agent-tools/internal";
import type { z } from "zod";

/**
 * Starts this same CLI again as somebody else, gives it a job through a pipe,
 * and hands over each line that it says. Returns its exit code. On `stop`, it
 * tells the other side, and still waits for its end.
 */
export async function runSelf<Schema extends z.ZodType>(
  command: string[],
  job: unknown,
  schema: Schema,
  onEvent: (event: z.output<Schema>) => void | Promise<void>,
  stop?: AbortSignal,
): Promise<number> {
  const child = Bun.spawn(command, {
    // Only root can put a file there.
    cwd: "/",
    stdin: "pipe",
    stdout: "pipe",
    // sudo's own words, and a crash.
    stderr: "inherit",
  });
  // Stays open: the other side stops when it closes.
  child.stdin.write(`${JSON.stringify(job)}\n`);
  child.stdin.flush();
  stop?.addEventListener("abort", () => child.stdin.end());
  try {
    const decoder = new TextDecoder();
    let rest = "";
    for await (const chunk of child.stdout) {
      const text = rest + decoder.decode(chunk, { stream: true });
      const lines = text.split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) await onEvent(read(line, schema));
    }
  } finally {
    child.stdin.end();
  }
  return child.exited;
}

function read<Schema extends z.ZodType>(line: string, schema: Schema) {
  try {
    return schema.parse(JSON.parse(line));
  } catch (cause) {
    const message = "One part of this didn't understand the other.";
    throw new ToolError("internal", message, { cause });
  }
}
