import { ToolError } from "./errors";
import type { ToolResult } from "./hosted-api";

/** Turns a failure into a result that's safe to show. `onUnexpected` logs the rest and says what to show instead. */
export async function attempt(
  run: () => Promise<unknown>,
  onUnexpected: (error: unknown) => string,
): Promise<ToolResult> {
  try {
    return { ok: true, output: await run() };
  } catch (error) {
    if (error instanceof ToolError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    return {
      ok: false,
      error: { code: "internal", message: onUnexpected(error) },
    };
  }
}
