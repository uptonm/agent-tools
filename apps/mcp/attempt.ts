import { ToolError, type ToolResult } from "@agent-tools/internal";

/** Turns a failure into something safe to show. Unexpected ones only go to the logs. */
export async function attempt(
  run: () => Promise<unknown>,
): Promise<ToolResult> {
  try {
    return { ok: true, output: await run() };
  } catch (error) {
    if (error instanceof ToolError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    console.error(error);
    const message = "The hosted app failed. Its logs say why.";
    return { ok: false, error: { code: "internal", message } };
  }
}
