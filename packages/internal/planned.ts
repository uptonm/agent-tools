import type { z } from "zod";
import { type Plan, planned } from "./plan";
import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolContext,
} from "./tool";

/** A tool that plans its change with what `Context` holds, and does nothing else itself. */
export type PlannedTool<Input extends z.ZodObject, Context> = Omit<
  PreviewedTool<Input, Context>,
  "preview" | "run"
> & {
  plan(input: z.output<Input>, context: Context): Promise<Plan>;
};

/** `planned` for a whole connector. `connect` prepares what `plan` gets. */
export function definePlannedTool<Input extends z.ZodObject, Context>(
  { plan, ...definition }: PlannedTool<Input, Context>,
  connect: (context: ToolContext) => Promise<Context>,
): Tool {
  const tool: PreviewedTool<Input> = {
    ...definition,
    ...planned(async (context: ToolContext, input: z.output<Input>) =>
      plan(input, await connect(context)),
    ),
  };
  return defineTool<Input>(tool);
}
