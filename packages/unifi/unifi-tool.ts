import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { UnifiClient } from "./client";
import { connect } from "./connect";
import { connectToChange, type UnifiContext } from "./context";
import type { Plan } from "./operations/plan";

/** `defineTool` with the controller connected. */
export function defineUnifiTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, UnifiClient>,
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
  plan(input: z.output<Input>, context: UnifiContext): Promise<Plan>;
}

/** For a change that shows what is there now. Confirming it plans it again first. */
export function definePlannedTool<Input extends z.ZodObject>({
  plan,
  ...definition
}: PlannedTool<Input>): Tool {
  return defineTool<Input>({
    ...definition,
    preview: async (input, context) =>
      (await plan(input, await connectToChange(context))).description,
    run: async (input, context) =>
      (await plan(input, await connectToChange(context))).apply(),
  } satisfies PreviewedTool<Input>);
}
