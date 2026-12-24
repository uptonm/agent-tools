import {
  defineTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type SpotifyContext } from "./connect";

/** `defineTool` with Spotify connected. */
export function defineSpotifyTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, SpotifyContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });
}
