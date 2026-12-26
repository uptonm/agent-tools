import {
  fileOutputSchema,
  type Tool,
  type ToolResult,
} from "@agent-tools/internal";

/** A service response alone can't make the CLI write a file. */
export function withReturnedFile(tool: Tool, result: ToolResult): ToolResult {
  if (!result.ok || !tool.returnsFile) return result;
  return {
    ...result,
    returnsFile: fileOutputSchema.safeParse(result.output).success,
  };
}
