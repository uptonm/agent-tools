import {
  defineTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type GithubContext } from "./connect";

/** `defineTool` with GitHub connected. */
export function defineGithubTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, GithubContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    run: async (input, context) => ({
      content: await definition.run(input, await connect(context)),
    }),
  });
}
