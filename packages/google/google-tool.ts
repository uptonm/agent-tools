import {
  defineTool,
  type Tool,
  type ToolDefinition,
  ToolError,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { Access } from "./access";
import { createGoogleClient, type GoogleClient } from "./client";
import { readAccessToken } from "./connect";

/** Vercel caps a response at 4.5 MB, and MCP escapes the text a second time. */
const MAX_TEXT = 3_000_000;

/** `defineTool` with a client for the one kind of access the tool needs. */
export function defineGoogleTool<Input extends z.ZodObject>(
  access: Access,
  definition: ToolDefinition<Input, GoogleClient>,
): Tool {
  return defineTool<Input>({
    ...definition,
    async run(input, context) {
      const accessToken = await readAccessToken(context);
      const client = createGoogleClient(accessToken, access);
      const output = await definition.run(input, client);
      const isFile = definition.returnsFile;
      if (!isFile && Buffer.byteLength(JSON.stringify(output)) > MAX_TEXT) {
        throw new ToolError(
          "invalid_input",
          "The answer is over 3 MB, which is too large to send. Ask for less, for example with format: metadata or a lower limit.",
        );
      }
      return output;
    },
  });
}
