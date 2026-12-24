import { type ToolResult, attempt as tryTo } from "@agent-tools/internal";

/** `attempt`, with unexpected failures only in the hosted app's logs. */
export function attempt(run: () => Promise<unknown>): Promise<ToolResult> {
  return tryTo(run, (error) => {
    console.error(error);
    return "The hosted app failed. Its logs say why.";
  });
}
