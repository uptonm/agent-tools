import { type ToolResult, attempt as tryTo } from "@agent-tools/internal";
import { traceOf } from "./trace";

/** `attempt`, with unexpected failures only in the hosted app's logs. Those also say `what` failed. */
export function attempt(
  run: () => Promise<unknown>,
  what = "Something",
): Promise<ToolResult> {
  return tryTo(run, (error) => {
    console.error(`${what} failed: ${traceOf(error)}`);
    return "The hosted app failed. Its logs say why.";
  });
}
