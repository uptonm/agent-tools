import {
  type AnsweredCall,
  type CatalogTool,
  type CliPlatform,
  type ConnectorStatus,
  catalogSchema,
  cliDownloadSchema,
  cliReleaseSchema,
  connectorStatusesSchema,
  homeBoxStatusSchema,
  homeBoxTokenSchema,
  type MachineAnswer,
  machineAnswerSchema,
  machineCodeSchema,
  type NewMachine,
  type TerminalQuestion,
  ToolError,
  type ToolResult,
  toolResultSchema,
} from "@agent-tools/internal";
import type { z } from "zod";
import { type SavedLogin, SIGNED_OUT } from "./saved-login";

// Longer than a tool that makes several calls should take, so its error arrives first.
const TIMEOUT_MS = 60_000;

/** The only file that talks to the hosted app. */
async function send<Schema extends z.ZodType>(
  app: string,
  path: string,
  schema: Schema,
  options: {
    token?: string;
    body?: unknown;
    refusal?: string;
    timeoutMs?: number;
  } = {},
): Promise<z.output<Schema>> {
  const { token, body, refusal = SIGNED_OUT, timeoutMs = TIMEOUT_MS } = options;
  let response: Response;
  try {
    response = await fetch(new URL(path, app), {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "content-type": "application/json",
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    throw new ToolError("upstream", `${app} did not answer.`, { cause });
  }
  if (response.status === 401) {
    throw new ToolError("signed_out", refusal);
  }
  const isText = response.headers.get("content-type")?.startsWith("text/plain");
  if (response.status === 403 && isText) {
    throw new ToolError("not_allowed", await response.text());
  }
  const parsed = schema.safeParse(await response.json().catch(() => undefined));
  if (!response.ok || !parsed.success) {
    throw new ToolError(
      "upstream",
      `${app} sent an unexpected response (${response.status}).`,
    );
  }
  return parsed.data;
}

/** From before /device. After a rollback, the app can be older than the CLI. */
const TOO_NEW = "This agent-tools is newer than the app. Try again later.";

/** Asks the owner to connect this machine. Returns the code that they compare. */
export async function askToConnect(
  app: string,
  machine: NewMachine,
): Promise<string> {
  const { code } = await send(app, "/api/machines", machineCodeSchema, {
    body: machine,
    refusal: TOO_NEW,
  });
  return code;
}

/** What the owner answered. */
export async function getMachineAnswer({
  app,
  token,
}: SavedLogin): Promise<MachineAnswer> {
  const { answer } = await send(app, "/api/machines", machineAnswerSchema, {
    token,
    refusal: TOO_NEW,
    timeoutMs: 10_000,
  });
  return answer;
}

export async function getCatalog(login: SavedLogin): Promise<CatalogTool[]> {
  const { tools } = await send(login.app, "/api/tools", catalogSchema, {
    token: login.token,
  });
  return tools;
}

export async function getConnectorStatuses(
  login: SavedLogin,
): Promise<ConnectorStatus[]> {
  const { connectors } = await send(
    login.app,
    "/api/connectors",
    connectorStatusesSchema,
    { token: login.token },
  );
  return connectors;
}

/** What this machine needs as the home box. Both are null when it isn't. An older hosted app says nothing about the tunnel. */
export async function getHomeBoxTokens(
  login: SavedLogin,
): Promise<{ token: string | null; tunnelToken: string | null | undefined }> {
  const { token, tunnelToken } = await send(
    login.app,
    "/api/home-box/token",
    homeBoxTokenSchema,
    { token: login.token, body: {} },
  );
  return { token, tunnelToken: token === null ? null : tunnelToken };
}

/** Whether Home Connection works, as the hosted app sees it. Any machine of the owner may ask. */
export function getHomeConnection(login: SavedLogin) {
  return send(login.app, "/api/home-box/status", homeBoxStatusSchema, {
    token: login.token,
  });
}

/**
 * How far this machine's clock is ahead of the hosted app's, to within a
 * second. Undefined when it doesn't say. Any answer will do, also a refusal.
 */
export async function getClockLead(app: string): Promise<number | undefined> {
  const startedAt = Date.now();
  const response = await fetch(new URL("/api/machines", app), {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => undefined);
  const theirs = Date.parse(response?.headers.get("date") ?? "");
  if (Number.isNaN(theirs)) return undefined;
  // It says whole seconds, rounded down, at some time between the two.
  return (startedAt + Date.now()) / 2 - (theirs + 500);
}

/** A ToolResult's output, or its error as ours. */
function outputOf(result: ToolResult): unknown {
  if (result.ok) return result.output;
  const { code, message, preview } = result.error;
  throw new ToolError(code, message, { preview });
}

async function ask({ app, token }: SavedLogin, path: string, body?: unknown) {
  return outputOf(await send(app, path, toolResultSchema, { token, body }));
}

/** Uses a tool. When its service has a question for the owner first, `answer` returns their yes, or throws. */
export async function callTool(
  { app, token }: SavedLogin,
  name: string,
  input: Record<string, unknown>,
  answer: (question: TerminalQuestion) => Promise<string>,
): Promise<unknown> {
  const path = `/api/tools/${encodeURIComponent(name)}`;
  let result = await send(app, path, toolResultSchema, { token, body: input });
  while (!result.ok && result.error.question) {
    const { question } = result.error;
    const choice = await answer(question);
    const { ticket } = question;
    const body: AnsweredCall = { input, ticket, choice };
    const again = `${path}/answer`;
    result = await send(app, again, toolResultSchema, { token, body });
  }
  return outputOf(result);
}

/** The number of the newest release. */
export async function getNewestRelease(login: SavedLogin): Promise<number> {
  return cliReleaseSchema.parse(await ask(login, "/api/cli/release")).release;
}

export async function getDownload(login: SavedLogin, platform: CliPlatform) {
  return cliDownloadSchema.parse(
    await ask(login, "/api/cli/release", { platform }),
  );
}
