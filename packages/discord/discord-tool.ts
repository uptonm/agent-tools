import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type DiscordContext } from "./connect";

/** `defineTool` with Discord connected. */
export function defineDiscordTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, DiscordContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });
}

/** The same for a change whose refusal shows where it goes and what is there now. */
export function definePreviewedTool<Input extends z.ZodObject>(
  definition: PreviewedTool<Input, DiscordContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    preview: async (input, context) =>
      definition.preview(input, await connect(context)),
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  } satisfies PreviewedTool<Input>);
}
