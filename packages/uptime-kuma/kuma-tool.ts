import {
  defineTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type KumaContext } from "./connect";

/** `defineTool` with the way to read Uptime Kuma worked out. */
export const defineKumaTool = <Input extends z.ZodObject>(
  definition: ToolDefinition<Input, KumaContext>,
): Tool =>
  defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });
