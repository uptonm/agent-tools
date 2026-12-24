import {
  defineTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { AssistantClient } from "./client";
import { connect } from "./connect";

/** `defineTool` with Home Assistant connected. */
export function defineAssistantTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, AssistantClient>,
): Tool {
  return defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });
}
