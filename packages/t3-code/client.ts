import { z } from "zod";
import { tokenAddress } from "./address";
import { ask, NoAnswer, unexpected } from "./ask";
import { makeSureItsT3Code } from "./recognise";
import { refusalFrom, signInEnded } from "./refusals";

/**
 * Talks to T3 Code's own server for agents, at `/mcp`: the only place that
 * takes the sign-in's token. It speaks MCP without a session, so each call
 * stands alone.
 *
 * With that token anyone can start agents on the user's machine. So this only
 * knows T3 Code's tools by name that something here needs, and nothing takes a
 * tool's name or its inputs from outside this package.
 */

const PROTOCOL = "2026-07-28";
/** For all tries of a call together. */
const READ_TIMEOUT_MS = 20_000;
const ATTEMPTS = 3;

const META = {
  "io.modelcontextprotocol/protocolVersion": PROTOCOL,
  "io.modelcontextprotocol/clientInfo": { name: "Agent Tools", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": {},
};

/** T3 Code's tools that only look. */
type Look =
  | "orchestrator_capabilities"
  | "t3_environment_read"
  | "t3_project_list"
  | "t3_thread_read";

const answerSchema = z.object({
  result: z.object({
    isError: z.boolean().default(false),
    content: z.array(z.object({ text: z.string().default("") })).default([]),
    // A refusal comes without it.
    structuredContent: z.unknown().optional(),
  }),
});

export interface T3CodeClient {
  /** Uses one that only looks. Tried again when nothing answers. */
  look<Schema extends z.ZodType>(
    tool: Look,
    input: Readonly<Record<string, unknown>>,
    schema: Schema,
  ): Promise<z.output<Schema>>;
}

/** Make one for each thing to do. */
export function createT3CodeClient({
  address,
  accessToken,
}: {
  address: string;
  accessToken: string;
}): T3CodeClient {
  let isSure = false;

  async function call(tool: Look, input: object, signal: AbortSignal) {
    if (!isSure) await makeSureItsT3Code(address, signal);
    isSure = true;
    const { status, body } = await ask(tokenAddress(address, "/mcp"), {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": PROTOCOL,
        "mcp-method": "tools/call",
        "mcp-name": tool,
      },
      body: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: tool, arguments: input, _meta: META },
      },
      signal,
    });
    if (status === 401) throw signInEnded();
    const { data } = answerSchema.safeParse(body);
    if (status !== 200 || !data) throw unexpected(status);
    const { isError, content, structuredContent } = data.result;
    if (isError) throw refusalFrom(content[0]?.text ?? "");
    return structuredContent;
  }

  return {
    async look(tool, input, schema) {
      const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
      for (let attempt = 1; ; attempt++) {
        try {
          const parsed = schema.safeParse(await call(tool, input, signal));
          if (parsed.success) return parsed.data;
          throw unexpected();
        } catch (error) {
          const isLast = attempt === ATTEMPTS || signal.aborted;
          if (isLast || !(error instanceof NoAnswer)) throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
      }
    },
  };
}
