import {
  defineTool,
  type PreviewedTool,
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

/** The same for a change whose refusal shows what is there now. */
export function definePreviewedTool<Input extends z.ZodObject>(
  definition: PreviewedTool<Input, AssistantClient>,
): Tool {
  return defineTool<Input>({
    ...definition,
    preview: async (input, context) =>
      definition.preview(input, await connect(context)),
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  } satisfies PreviewedTool<Input>);
}
