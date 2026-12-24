import {
  defineTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { UnifiClient } from "./client";
import { connect } from "./connect";

/** `defineTool` with the controller connected. */
export function defineUnifiTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, UnifiClient>,
): Tool {
  return defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });
}
