import type { z } from "zod";
import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolContext,
} from "./tool";

/** A change that was looked into and not made yet. */
export interface Plan {
  /** What is there now and what would change, for whoever has to confirm it. */
  readonly description: string;
  apply(): Promise<object>;
}

/**
 * A change that is planned first, against things as they are. Planning only
 * reads, and refuses what can't or mustn't happen. The refusal without
 * `confirm` and the owner's approval show that plan, and a confirmed call makes
 * it again before it changes anything.
 */
export type PlannedTool<Input extends z.ZodObject, Context> = Omit<
  PreviewedTool<Input, Context>,
  "preview" | "run"
> & {
  plan(input: z.output<Input>, context: Context): Promise<Plan>;
};

/** `connect` prepares what `plan` gets. */
export function definePlannedTool<Input extends z.ZodObject, Context>(
  { plan, ...definition }: PlannedTool<Input, Context>,
  connect: (context: ToolContext) => Promise<Context>,
): Tool {
  const tool: PreviewedTool<Input> = {
    ...definition,
    preview: async (input, context) =>
      (await plan(input, await connect(context))).description,
    run: async (input, context) =>
      (await plan(input, await connect(context))).apply(),
  };
  return defineTool<Input>(tool);
}
