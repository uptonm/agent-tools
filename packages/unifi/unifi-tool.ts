import {
  definePlannedTool,
  defineTool,
  type PlannedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { UnifiClient } from "./client";
import { connect } from "./connect";
import { connectToChange, type UnifiContext } from "./context";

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

/** `definePlannedTool` with the controller connected, for everything that shows first what it would change. */
export const defineUnifiChange = <Input extends z.ZodObject>(
  definition: PlannedTool<Input, UnifiContext>,
): Tool => definePlannedTool<Input, UnifiContext>(definition, connectToChange);
