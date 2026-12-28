import { NotSure } from "@agent-tools/internal";
import { z } from "zod";
import { tokenAddress } from "./address";
import { ask, NoAnswer, unexpected } from "./ask";
import { makeSureItsT3Code } from "./recognise";
import { notUnderstood, Refused, refusalFrom, signInEnded } from "./refusals";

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
/** To make sure that it's T3 Code. Nothing was sent when this runs out. */
const CHECK_TIMEOUT_MS = 10_000;
/** T3 Code fetches a project's newest commits before it says that a thread has started. */
const CHANGE_TIMEOUT_MS = 45_000;
const ATTEMPTS = 3;
/** JSON-RPC: the tool or its inputs aren't known there, so it never ran. */
const INVALID_PARAMS = -32602;

const META = {
  "io.modelcontextprotocol/protocolVersion": PROTOCOL,
  "io.modelcontextprotocol/clientInfo": { name: "Agent Tools", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": {},
};

/** T3 Code's tools that only look. */
type Look =
  | "orchestrator_capabilities"
  | "t3_environment_read"
  | "t3_environment_links"
  | "t3_project_list"
  | "t3_project_read"
  | "list_scheduled_tasks"
  | "t3_thread_list"
  | "t3_thread_read";

// These mixed tools also have read-only actions.
type ReadAction =
  | {
      readonly tool: "t3_pending_request";
      readonly input: Input & { readonly action: "read" };
    }
  | {
      readonly tool: "t3_workflow";
      readonly input: Input & { readonly action: "read" };
    };

/** And those that change something. */
type Change = "t3_thread_interrupt" | "t3_thread_launch" | "t3_thread_send";

type Input = Readonly<Record<string, unknown>>;

const answerSchema = z.object({
  result: z.object({
    isError: z.boolean().default(false),
    content: z.array(z.object({ text: z.string().default("") })).default([]),
    // A refusal comes without it.
    structuredContent: z.unknown().optional(),
  }),
});
const notRunSchema = z.object({
  error: z.object({ code: z.literal(INVALID_PARAMS) }),
});

export interface T3CodeClient {
  /** Uses one that only looks. Tried again when nothing answers. */
  look<Schema extends z.ZodType>(
    tool: Look,
    input: Input,
    schema: Schema,
  ): Promise<z.output<Schema>>;
  lookAction<Schema extends z.ZodType>(
    request: ReadAction,
    schema: Schema,
  ): Promise<z.output<Schema>>;
  /**
   * Uses one that changes something. It's sent once. Throws `NotSure` when it
   * may have been done, and with any other error it wasn't, but for what
   * `stopThread` says.
   */
  change<Schema extends z.ZodType>(
    tool: Change,
    input: Input,
    schema: Schema,
  ): Promise<z.output<Schema>>;
  /** Only for names checked against the generated connector catalog. */
  apiCall(
    tool: string,
    input: Input,
    read: boolean,
    modeLimit?: string,
  ): Promise<unknown>;
}

/** Keep the same connection and send each request to the chosen linked machine. */
export function atEnvironment(
  client: T3CodeClient,
  environmentId: string,
): T3CodeClient {
  return {
    look: (tool, input, schema) =>
      client.look(tool, { ...input, environmentId }, schema),
    lookAction: ({ tool, input }, schema) =>
      client.lookAction({ tool, input: { ...input, environmentId } }, schema),
    change: (tool, input, schema) =>
      client.change(tool, { ...input, environmentId }, schema),
    apiCall: (tool, input, read, modeLimit) =>
      client.apiCall(tool, { ...input, environmentId }, read, modeLimit),
  };
}

export interface RelayCall {
  jsonrpc: "2.0";
  id: 1;
  method: "tools/call";
  params: { name: string; arguments: Input };
}
export type Relay = (
  tool: string,
  input: Input,
) => Promise<RelayCall | undefined>;

/** Make one for each thing to do. */
export function createT3CodeClient(
  {
    address,
    accessToken,
  }: {
    address: string;
    accessToken: string;
  },
  relay?: Relay,
): T3CodeClient {
  let isSure = false;

  async function check(signal: AbortSignal) {
    if (!isSure) await makeSureItsT3Code(address, signal);
    isSure = true;
  }

  async function call(
    tool: string,
    input: Input,
    signal: AbortSignal,
    modeLimit?: string,
  ) {
    const request = (await relay?.(tool, input)) ?? {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: tool, arguments: input },
    };
    const { status, body } = await ask(tokenAddress(address, "/mcp"), {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": PROTOCOL,
        "mcp-method": "tools/call",
        "mcp-name": tool,
        ...(modeLimit && { "t3-mode-limit": modeLimit }),
      },
      body: {
        ...request,
        params: { ...request.params, _meta: META },
      },
      signal,
    });
    if (status === 401) throw signInEnded();
    if (notRunSchema.safeParse(body).success) throw notUnderstood();
    const { data } = answerSchema.safeParse(body);
    if (status !== 200 || !data) throw unexpected(status);
    const { isError, content, structuredContent } = data.result;
    if (isError) throw refusalFrom(content[0]?.text ?? "");
    return { structuredContent, content };
  }

  async function readCall<T>(run: (signal: AbortSignal) => Promise<T>) {
    const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
    for (let attempt = 1; ; attempt++) {
      try {
        await check(signal);
        return await run(signal);
      } catch (error) {
        const isLast = attempt === ATTEMPTS || signal.aborted;
        if (isLast || !(error instanceof NoAnswer)) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }

  async function changeCall<T>(run: (signal: AbortSignal) => Promise<T>) {
    await check(AbortSignal.timeout(CHECK_TIMEOUT_MS));
    const signal = AbortSignal.timeout(CHANGE_TIMEOUT_MS);
    try {
      return await run(signal);
    } catch (error) {
      // Whatever isn't a clear no from T3 Code may have come too late.
      throw error instanceof Refused ? error : new NotSure();
    }
  }

  function look<Schema extends z.ZodType>(
    tool: Look | ReadAction["tool"],
    input: Input,
    schema: Schema,
  ): Promise<z.output<Schema>> {
    return readCall(async (signal) => {
      const parsed = schema.safeParse(
        (await call(tool, input, signal)).structuredContent,
      );
      if (!parsed.success) throw unexpected();
      return parsed.data;
    });
  }

  return {
    look,
    lookAction: ({ tool, input }, schema) => look(tool, input, schema),
    change: (tool, input, schema) =>
      changeCall(async (signal) =>
        schema.parse((await call(tool, input, signal)).structuredContent),
      ),
    async apiCall(tool, input, read, modeLimit) {
      const run = async (signal: AbortSignal) => {
        const { structuredContent, content } = await call(
          tool,
          input,
          signal,
          modeLimit,
        );
        return (
          structuredContent ?? {
            text: content.map(({ text }) => text).filter(Boolean),
          }
        );
      };
      return read ? readCall(run) : changeCall(run);
    },
  };
}
