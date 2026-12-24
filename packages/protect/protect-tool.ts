import {
  defineTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { ProtectClient } from "./client";
import { connect } from "./connect";

/** `defineTool` with a session on the console. */
export function defineProtectTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, ProtectClient>,
): Tool {
  return defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });
}
