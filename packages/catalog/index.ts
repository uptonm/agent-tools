import type { Tool } from "@agent-tools/internal";
import { linearTools } from "@agent-tools/linear";

/** Every tool, listed once. The CLI and the MCP server both read this. */
export const catalog: readonly Tool[] = [...linearTools];
