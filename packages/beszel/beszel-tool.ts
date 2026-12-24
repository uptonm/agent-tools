import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { BeszelClient } from "./client";
import { connect } from "./connect";

/** `defineTool` with a client for the hub. */
export const defineBeszelTool = <Input extends z.ZodObject>(
  definition: ToolDefinition<Input, BeszelClient>,
): Tool =>
  defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });

/** The same for a change whose refusal shows what is there now. */
export const definePreviewedTool = <Input extends z.ZodObject>(
  definition: PreviewedTool<Input, BeszelClient>,
): Tool =>
  defineTool<Input>({
    ...definition,
    preview: async (input, context) =>
      definition.preview(input, await connect(context)),
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  } satisfies PreviewedTool<Input>);
