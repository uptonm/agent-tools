import { createHash } from "node:crypto";
import { type ToolContext, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { Access } from "../access";
import { fetchGoogle, isTimeout, withCaution } from "../client";
import { NoAnswer } from "../errors";
import { SERVERS, type Server } from "./addresses";
import { readQuestion, withAnswer } from "./question";
import { refusalFrom } from "./refusals";

/**
 * Talks to Google's own servers for agents. From February 1, 2027, Google's
 * terms want agents to go through these and not through its APIs:
 * https://workspace.google.com/terms/ai-tools/
 *
 * They speak MCP without a session, so each call stands alone.
 */

const PROTOCOL = "2026-07-28";
const READ_TIMEOUT_MS = 20_000;
const CHANGE_TIMEOUT_MS = 40_000;
const ATTEMPTS = 3;

/** Without `elicitation`, Google refuses what it would ask the owner about. */
const META = {
  "io.modelcontextprotocol/protocolVersion": PROTOCOL,
  "io.modelcontextprotocol/clientInfo": { name: "Agent Tools", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": { elicitation: { form: {} } },
};

const contentSchema = z.array(
  z.looseObject({
    text: z.string().optional(),
    resource: z
      .looseObject({
        blob: z.string().optional(),
        mimeType: z.string().optional(),
      })
      .optional(),
  }),
);
const resultSchema = z.looseObject({
  resultType: z.string().default("complete"),
  isError: z.boolean().default(false),
  content: contentSchema.default([]),
  structuredContent: z.unknown(),
});
type Result = z.output<typeof resultSchema>;

/** The inputs of one of Google's tools. What's undefined is left out. */
type Input = Readonly<Record<string, unknown>>;

export interface GoogleServers {
  /** Uses one of Google's tools that only looks. */
  read<Schema extends z.ZodType>(
    server: Server,
    tool: string,
    input: Input,
    schema: Schema,
  ): Promise<z.output<Schema>>;
  /** The same for one that answers with a file. */
  readFile(
    tool: string,
    input: Input,
  ): Promise<{ bytes: Buffer; mimeType: string | undefined }>;
  /**
   * Uses one that changes something. Throws `ServiceAsks` when Google wants to
   * ask the owner first. A tool of ours should only do this once, because
   * nobody can be asked in the middle.
   */
  change<Schema extends z.ZodType>(
    server: Server,
    tool: string,
    input: Input,
    schema: Schema,
  ): Promise<z.output<Schema>>;
}

/** The JSON of an answer, which Google sends either plainly or as an event. */
async function readBody(response: Response): Promise<unknown> {
  try {
    const text = await response.text();
    const isStream = response.headers
      .get("content-type")
      ?.includes("text/event-stream");
    if (!isStream) return JSON.parse(text);
    const events = text.split(/\r?\n\r?\n/).flatMap((event) => {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice("data:".length).trimStart());
      return data.length > 0 ? [JSON.parse(data.join("\n"))] : [];
    });
    // Before the answer, there can be news about the progress.
    return events.findLast((event) => "result" in event || "error" in event);
  } catch {
    return undefined;
  }
}

const unexpected = (cause?: unknown) =>
  new NoAnswer("Google sent an unexpected response.", { cause });

/** What a tool answers with, for a program if it says so, and otherwise as text. */
function outputOf<Schema extends z.ZodType>(
  { structuredContent, content }: Result,
  schema: Schema,
): z.output<Schema> {
  let output = structuredContent;
  try {
    output ??= JSON.parse(
      content.map(({ text }) => text ?? "").join("") || "{}",
    );
  } catch (cause) {
    throw unexpected(cause);
  }
  const parsed = schema.safeParse(output);
  if (parsed.success) return parsed.data;
  throw unexpected(parsed.error);
}

/** A client for one call of one of our tools, with the kind of access that it needs. */
export function createGoogleServers(
  accessToken: string,
  access: Access,
  answer?: ToolContext["answer"],
): GoogleServers {
  /** Whether Google may have changed something for this call already. */
  let hasChanged = false;

  async function send(
    server: Server,
    tool: string,
    input: Input,
    extra: object,
    timeoutMs: number,
  ): Promise<Result> {
    const url = new URL(`https://${SERVERS[server].host}/mcp/v1`);
    const response = await fetchGoogle(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": PROTOCOL,
        // Google's guide doesn't name these two, and its servers refuse a call without them.
        "mcp-method": "tools/call",
        "mcp-name": tool,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: tool, arguments: input, ...extra, _meta: META },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await readBody(response);
    const { result } =
      z.object({ result: resultSchema }).safeParse(body).data ?? {};
    if (response.ok && result && !result.isError) return result;
    if (response.ok && body === undefined) throw unexpected();
    throw refusalFrom(response.status, body, server, access);
  }

  /** Tries again when that can help. Only for what changes nothing. */
  async function look(server: Server, tool: string, input: Input) {
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await send(server, tool, input, {}, READ_TIMEOUT_MS);
        if (result.resultType !== "input_required") return result;
        throw new ToolError(
          "not_allowed",
          `${SERVERS[server].label} only shows this after the owner confirmed it, and nobody can ask them about reading here. They can open it in ${SERVERS[server].label} itself.`,
        );
      } catch (error) {
        if (!(error instanceof ToolError)) throw error;
        const isTemporary =
          error.code === "rate_limited" || error instanceof NoAnswer;
        if (!isTemporary || attempt === ATTEMPTS || isTimeout(error)) {
          throw error;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }

  return {
    async read(server, tool, input, schema) {
      return outputOf(await look(server, tool, input), schema);
    },

    async readFile(tool, input) {
      const { content, structuredContent } = await look("drive", tool, input);
      const file = content.find(({ resource }) => resource?.blob)?.resource;
      // Google doesn't say in which of these two ways it sends one.
      const inline = z
        .object({ content: z.base64(), mimeType: z.string().optional() })
        .safeParse(structuredContent).data;
      const base64 = file?.blob ?? inline?.content;
      if (base64 === undefined) throw unexpected();
      const mimeType = file?.mimeType ?? inline?.mimeType;
      return { bytes: Buffer.from(base64, "base64"), mimeType };
    },

    async change(server, tool, input, schema) {
      const call = createHash("sha256")
        .update(JSON.stringify([server, tool, input]))
        .digest("base64url");
      // The answer is for the first change, because Google asked about that one.
      const extra = answer && !hasChanged ? withAnswer(answer, call) : {};
      try {
        const result = await send(
          server,
          tool,
          input,
          extra,
          CHANGE_TIMEOUT_MS,
        );
        if (result.resultType !== "input_required") {
          hasChanged = true;
          return outputOf(result, schema);
        }
        const asks = readQuestion(server, result, call);
        if (!hasChanged) throw asks;
        throw new ToolError(
          "not_allowed",
          `${SERVERS[server].label} wants the owner to confirm this one, and nobody can ask them in the middle of a call. This one wasn't changed. What came before it was.`,
        );
      } catch (error) {
        if (!(error instanceof NoAnswer)) throw error;
        hasChanged = true;
        throw withCaution(error);
      }
    },
  };
}
