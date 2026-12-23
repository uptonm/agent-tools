import {
  defineTool,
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
