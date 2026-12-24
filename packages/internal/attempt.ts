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
      const { code, message, preview } = error;
      return {
        ok: false,
        error: { code, message, ...(preview && { preview }) },
      };
    }
    return {
      ok: false,
      error: { code: "internal", message: onUnexpected(error) },
    };
  }
}
