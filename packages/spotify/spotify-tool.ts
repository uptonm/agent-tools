import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type SpotifyContext } from "./connect";

/** `defineTool` with Spotify connected. */
export function defineSpotifyTool<Input extends z.ZodObject>(
  definition:
    | ToolDefinition<Input, SpotifyContext>
    | PreviewedTool<Input, SpotifyContext>,
): Tool {
  const run: ToolDefinition<Input>["run"] = async (input, context) =>
    definition.run(input, await connect(context));
  if (!("preview" in definition)) {
    return defineTool<Input>({ ...definition, run });
  }
  return defineTool<Input>({
    ...definition,
    run,
    preview: async (input, context) =>
      definition.preview(input, await connect(context)),
  } satisfies PreviewedTool<Input>);
}
