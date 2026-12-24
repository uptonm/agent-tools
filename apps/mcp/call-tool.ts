import { catalog } from "@agent-tools/catalog";
import { ToolError, type ToolResult } from "@agent-tools/internal";
import { recordCall } from "./db/activity";
import { neonKeyStore } from "./db/key-store";

export interface Caller {
  readonly userId: string;
  readonly machineId: string;
}

async function run(
  userId: string,
  name: string,
  input: unknown,
): Promise<ToolResult> {
  try {
    const tool = catalog.find((candidate) => candidate.name === name);
    if (!tool) throw new ToolError("invalid_input", "No such tool.");
    const output = await tool.run(input, { userId, keys: neonKeyStore });
    return { ok: true, output };
  } catch (error) {
    if (error instanceof ToolError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    console.error(error);
    const message = "The hosted app failed. Its logs say why.";
    return { ok: false, error: { code: "internal", message } };
  }
}

/** Files and long text don't belong in the log. */
function shorten(input: unknown): unknown {
  return JSON.parse(
    JSON.stringify(input ?? null, (_, value) =>
      typeof value === "string" && value.length > 1_000
        ? `${value.slice(0, 100)}... (${value.length} characters)`
        : value,
    ),
  );
}

/** The one way to run a tool, for the CLI and MCP alike, so every call is logged. */
export async function callTool(
  { userId, machineId }: Caller,
  name: string,
  input: unknown,
): Promise<ToolResult> {
  const startedAt = performance.now();
  const result = await run(userId, name, input);
  await recordCall({
    userId,
    machineId,
    tool: name,
    input: shorten(input),
    errorCode: result.ok ? null : result.error.code,
    errorMessage: result.ok ? null : result.error.message,
    durationMs: Math.round(performance.now() - startedAt),
  });
  return result;
}
