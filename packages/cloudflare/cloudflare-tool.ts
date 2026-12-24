import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { type CloudflareContext, connect } from "./connect";

/** `defineTool` with Cloudflare connected. */
export function defineCloudflareTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, CloudflareContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });
}

/** The same for a change whose refusal shows what would change. */
export function definePreviewedTool<Input extends z.ZodObject>(
  definition: PreviewedTool<Input, CloudflareContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    preview: async (input, context) =>
      definition.preview(input, await connect(context)),
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  } satisfies PreviewedTool<Input>);
}
