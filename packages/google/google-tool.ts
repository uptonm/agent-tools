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
import { WAY } from "./way";

/** Vercel caps a response at 4.5 MB, and MCP escapes the text a second time. */
const MAX_TEXT = 3_000_000;
const requiredAccess = new Map<string, Access>();

export const accessOfTool = (name: string) => requiredAccess.get(name);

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
  requiredAccess.set(definition.name, access);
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
  } satisfies PreviewedTool<Input>);
}

/** The same through Google's own servers, with whatever is different about it there. */
interface ThroughServers<Input extends z.ZodObject> {
  description?: string;
  run(input: z.output<Input>, servers: GoogleServers): Promise<unknown>;
}

type EarlierTool<Input extends z.ZodObject> = ToolDefinition<
  Input,
  GoogleClient
> & {
  /** `undefined` where Google's servers can't do it. Then the tool goes away with the APIs. */
  throughServers: ThroughServers<Input> | undefined;
};

/**
 * For the tools from before Google had servers for agents. `WAY` says how they
 * get to Google, and leaves out those that can't get there any more.
 */
export function defineGoogleTool<Input extends z.ZodObject>(
  access: ApiAccess,
  { throughServers, ...definition }: EarlierTool<Input>,
): readonly Tool[] {
  requiredAccess.set(definition.name, access);
  if (WAY === "servers") {
    if (!throughServers) return [];
    return [defineServerTool(access, { ...definition, ...throughServers })];
  }
  return [
    defineTool<Input>({
      ...definition,
      async run(input, context) {
        const accessToken = await readAccessToken(context);
        const client = createGoogleClient(accessToken, access);
        const output = await definition.run(input, client);
        if (!definition.returnsFile) checkSize(output);
        return output;
      },
    }),
  ];
}
