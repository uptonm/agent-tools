import type { Tool as OurTool, ToolEffect } from "@agent-tools/internal";
import type { Tool, ToolAnnotations } from "@modelcontextprotocol/server";

const ANNOTATIONS: Record<ToolEffect, ToolAnnotations> = {
  read: { readOnlyHint: true, destructiveHint: false },
  write: { readOnlyHint: false, destructiveHint: false },
  destructive: { readOnlyHint: false, destructiveHint: true },
};

/** A tool as MCP describes it, in the list and in what `find_tools` finds. */
export const toMcpTool = ({
  name,
  description,
  effect,
  inputSchema,
}: Pick<OurTool, "name" | "description" | "effect"> & {
  inputSchema: object;
}): Tool => ({
  name,
  description,
  // Zod and the SDK have different types for the same JSON Schema.
  inputSchema: inputSchema as Tool["inputSchema"],
  annotations: ANNOTATIONS[effect],
});
