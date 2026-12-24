import {
  definePlannedTool,
  defineTool,
  type PlannedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type GithubContext } from "./connect";

/** `definePlannedTool` with GitHub connected, for everything that changes something. */
export function defineGithubChange<Input extends z.ZodObject>({
  plan,
  ...definition
}: PlannedTool<Input, GithubContext>): Tool {
  return definePlannedTool<Input, GithubContext>(
    {
      ...definition,
      async plan(input, context) {
        const { apply, ...rest } = await plan(input, context);
        return { ...rest, apply: async () => ({ content: await apply() }) };
      },
    },
    connect,
  );
}

/** `defineTool` with GitHub connected, for everything that only looks. GitHub itself refuses it a change. Only `getWithDrafts` asks with more. */
export function defineGithubTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input, GithubContext>,
): Tool {
  return defineTool<Input>({
    ...definition,
    run: async (input, context) => ({
      content: await definition.run(input, await connect(context, "look")),
    }),
  });
}
