import {
  type CatalogTool,
  type CliPlatform,
  type ConnectorStatus,
  catalogSchema,
  cliDownloadSchema,
  cliReleaseSchema,
  cliSignInSchema,
  connectorStatusesSchema,
  homeBoxTokenSchema,
  machineTokenSchema,
  ToolError,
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
  options: { token?: string; body?: unknown; refusal?: string } = {},
): Promise<z.output<Schema>> {
  const { token, body, refusal = SIGNED_OUT } = options;
  let response: Response;
  try {
    response = await fetch(new URL(path, app), {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "content-type": "application/json",
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    throw new ToolError("upstream", `${app} did not answer.`, { cause });
  }
  if (response.status === 401) {
    throw new ToolError("signed_out", refusal);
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

export function getCliSignIn(app: string) {
  return send(app, "/api/cli/sign-in", cliSignInSchema);
}

export async function registerMachine(
  app: string,
  clerkToken: string,
  machine: { name: string; system: string },
): Promise<string> {
  const { token } = await send(app, "/api/machines", machineTokenSchema, {
    token: clerkToken,
    body: machine,
    refusal: "That account can't use this app.",
  });
  return token;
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

/** For an answer that is a ToolResult: its output, or its error as ours. */
async function ask(
  { app, token }: SavedLogin,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const result = await send(app, path, toolResultSchema, { token, body });
  if (result.ok) return result.output;
  const { code, message, preview } = result.error;
  throw new ToolError(code, message, { preview });
}

export function callTool(
  login: SavedLogin,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  return ask(login, `/api/tools/${encodeURIComponent(name)}`, input);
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
