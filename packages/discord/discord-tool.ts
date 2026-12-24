import {
  defineTool,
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
