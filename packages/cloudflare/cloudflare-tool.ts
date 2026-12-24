import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { type CloudflareContext, connect } from "./connect";
import type { Plan } from "./operations/plan";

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

interface PlannedTool<Input extends z.ZodObject>
  extends Omit<PreviewedTool<Input>, "preview" | "run"> {
  /** Looks at what is there now, and refuses what would hurt. Only its `apply` changes anything. */
  plan(input: z.output<Input>, context: CloudflareContext): Promise<Plan>;
}

/** For a change that shows what is there now. Confirming it plans it again first. */
export function definePlannedTool<Input extends z.ZodObject>({
  plan,
  ...definition
}: PlannedTool<Input>): Tool {
  return defineTool<Input>({
    ...definition,
    preview: async (input, context) =>
      (await plan(input, await connect(context))).description,
    run: async (input, context) =>
      (await plan(input, await connect(context))).apply(),
  } satisfies PreviewedTool<Input>);
}
