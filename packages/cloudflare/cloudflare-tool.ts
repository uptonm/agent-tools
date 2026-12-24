import {
  definePlannedTool,
  defineTool,
  type PlannedTool,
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

/** `definePlannedTool` with Cloudflare connected, for everything that shows first what it would change. */
export const defineCloudflareChange = <Input extends z.ZodObject>(
  definition: PlannedTool<Input, CloudflareContext>,
): Tool => definePlannedTool<Input, CloudflareContext>(definition, connect);
