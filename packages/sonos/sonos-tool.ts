import {
  defineTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { SonosClient } from "./client";
import { connect } from "./connect";

/** `defineTool` with a client for the speakers. */
export const defineSonosTool = <Input extends z.ZodObject>(
  definition: ToolDefinition<Input, SonosClient>,
): Tool =>
  defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });
