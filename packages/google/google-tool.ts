import {
  defineTool,
  type PreviewedTool,
  type Tool,
  type ToolContext,
  type ToolDefinition,
  ToolError,
} from "@agent-tools/internal";
import type { z } from "zod";
import type { Access } from "./access";
import {
  type ApiAccess,
  createGoogleClient,
  type GoogleClient,
  grantedAccess,
} from "./client";
import { readAccessToken } from "./connect";
import { notGranted } from "./errors";
import { createGoogleServers, type GoogleServers } from "./servers/client";
import { way } from "./way";

/** Vercel caps a response at 4.5 MB, and MCP escapes the text a second time. */
const MAX_TEXT = 3_000_000;

function checkSize(output: unknown): void {
  if (Buffer.byteLength(JSON.stringify(output)) <= MAX_TEXT) return;
  throw new ToolError(
    "invalid_input",
    "The answer is over 3 MB, which is too large to send. Ask for less, for example with format: metadata or a lower limit.",
  );
}

/** Google's servers, for a sign-in that covers what the tool needs. */
async function connectServers(
  access: Access,
  context: ToolContext,
): Promise<GoogleServers> {
  const accessToken = await readAccessToken(context);
  // Asked first, because somebody who connected earlier was asked for less.
  if (!(await grantedAccess(accessToken)).includes(access)) {
    throw new ToolError("unauthorized", notGranted(access));
  }
  return createGoogleServers(accessToken, access, context.answer);
}

/** `defineTool` for one that uses Google's own servers for agents. */
export function defineServerTool<Input extends z.ZodObject>(
  access: Access,
  definition:
    | ToolDefinition<Input, GoogleServers>
    | PreviewedTool<Input, GoogleServers>,
): Tool {
  const run = async (input: z.output<Input>, context: ToolContext) => {
    const servers = await connectServers(access, context);
    const output = await definition.run(input, servers);
    if (!definition.returnsFile) checkSize(output);
    return output;
  };
  if (!("preview" in definition)) {
    return defineTool<Input>({ ...definition, run });
  }
  return defineTool<Input>({
    ...definition,
    run,
    preview: async (input, context) =>
      definition.preview(input, await connectServers(access, context)),
  });
}

type EarlierTool<Input extends z.ZodObject> = ToolDefinition<
  Input,
  GoogleClient
> & {
  /**
   * The same through Google's own servers, for once `way.today` says so. Left
   * out where they can't do it, and then the tool disappears with the APIs.
   */
  throughServers?(
    input: z.output<Input>,
    servers: GoogleServers,
  ): Promise<unknown>;
};

/** For the tools from before Google had servers for agents: `way.today` says how they get there. */
export function defineGoogleTool<Input extends z.ZodObject>(
  access: ApiAccess,
  { throughServers, ...definition }: EarlierTool<Input>,
): Tool {
  return defineTool<Input>({
    ...definition,
    async run(input, context) {
      let output: unknown;
      if (way.today === "api") {
        const accessToken = await readAccessToken(context);
        const client = createGoogleClient(accessToken, access);
        output = await definition.run(input, client);
      } else {
        if (!throughServers) throw new Error(`${definition.name} is gone.`);
        const servers = await connectServers(access, context);
        output = await throughServers(input, servers);
      }
      if (!definition.returnsFile) checkSize(output);
      return output;
    },
  });
}
