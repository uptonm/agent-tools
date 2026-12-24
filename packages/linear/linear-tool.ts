import {
  defineTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type LinearContext } from "./connect";

/** `defineTool` with Linear connected, and with its warnings added to the result. */
export function defineLinearTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, LinearContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    async run(input, context) {
      const linear = await connect(context);
      const output = await definition.run(input, linear);
      const { warnings } = linear.client;
      return warnings.length > 0 ? { ...Object(output), warnings } : output;
    },
  });
}
