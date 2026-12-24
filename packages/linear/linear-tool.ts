import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type LinearContext } from "./connect";

/** `run` with Linear connected, and with its warnings added to the result. */
const withLinear =
  <Input extends z.ZodObject>({ run }: ToolDefinition<Input, LinearContext>) =>
  async (
    input: z.output<Input>,
    context: Parameters<typeof connect>[0],
  ): Promise<unknown> => {
    const linear = await connect(context);
    const output = await run(input, linear);
    const { warnings } = linear.client;
    return warnings.length > 0 ? { ...Object(output), warnings } : output;
  };

/** `defineTool` with Linear connected. */
export function defineLinearTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, LinearContext>,
): Tool {
  return defineTool<Input>({ ...definition, run: withLinear(definition) });
}

/** The same for a change whose refusal shows what is there now. */
export function definePreviewedTool<Input extends z.ZodObject>(
  definition: PreviewedTool<Input, LinearContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    preview: async (input, context) =>
      definition.preview(input, await connect(context)),
    run: withLinear(definition),
  } satisfies PreviewedTool<Input>);
}
