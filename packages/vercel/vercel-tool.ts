import {
  defineTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type VercelContext } from "./connect";

/** `defineTool` with Vercel connected. */
export function defineVercelTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, VercelContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });
}
