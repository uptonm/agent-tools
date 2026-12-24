import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { ACCESS, type Access, ALL_ACCESS, accessIn } from "./access";
import { errorFrom, notGranted } from "./errors";

/** The only file that talks to Google. */

const OAUTH = "https://oauth2.googleapis.com";
const TIMEOUT_MS = 15_000;
const FILE_TIMEOUT_MS = 25_000;
const ATTEMPTS = 3;
/** Access tokens are replaced this long before Google stops taking them. */
const EXPIRY_MARGIN_MS = 60_000;

export interface OAuthClient {
  clientId: string;
  clientSecret: string;
}

export interface GoogleCredentials extends OAuthClient {
  refreshToken: string;
}

type Query = Record<
  string,
  string | number | boolean | readonly string[] | undefined
>;

interface GoogleRequest {
  /** Each part is escaped, so an ID can't reach another address. */
  path: readonly string[];
  query?: Query;
  method?: "GET" | "POST" | "DELETE";
  /** For a POST that only asks something. */
  isRead?: boolean;
  body?: unknown;
}

export interface GoogleClient {
  json<Schema extends z.ZodType>(
    request: GoogleRequest,
    schema: Schema,
  ): Promise<z.output<Schema>>;
  /** For calls that answer with nothing. */
  done(request: GoogleRequest): Promise<void>;
  /** The bytes of a file, refusing one over `maxBytes`. */
  bytes(
    request: GoogleRequest,
    maxBytes: number,
    tooLarge: string,
  ): Promise<Buffer>;
}

async function fetchGoogle(url: string | URL, init: RequestInit) {
  try {
    return await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...init,
    });
  } catch (cause) {
    throw new ToolError("upstream", "Google did not answer.", { cause });
  }
}

/** After a timeout there is no time left to try again. */
const isTimeout = ({ cause }: ToolError) =>
  cause instanceof Error && cause.name === "TimeoutError";

/** For when nobody knows whether a change went through. */
const withCaution = ({ code, message, cause }: ToolError) =>
  new ToolError(
    code,
    `${message} The change may have been saved, so check before trying again.`,
    { cause },
  );

async function readJson<Schema extends z.ZodType>(
  response: Response,
  schema: Schema,
): Promise<z.output<Schema>> {
  const parsed = schema.safeParse(await response.json().catch(() => undefined));
  if (parsed.success) return parsed.data;
  throw new ToolError("upstream", "Google sent an unexpected response.", {
    cause: parsed.error,
  });
}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().default(3600),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
});

/** Asks for tokens, with either a code from Google's page or a refresh token. */
export async function requestToken(
  { clientId, clientSecret }: OAuthClient,
  grant: Record<string, string>,
): Promise<z.output<typeof tokenSchema>> {
  const response = await fetchGoogle(`${OAUTH}/token`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      ...grant,
    }),
  });
  if (response.ok) return readJson(response, tokenSchema);

  const body = z
    .object({ error: z.string() })
    .safeParse(await response.json().catch(() => undefined));
  switch (body.data?.error) {
    case "invalid_grant":
      throw new ToolError(
        "unauthorized",
        "Google no longer accepts this sign-in. Connect Google again on the Connectors page.",
      );
    case "invalid_client":
    case "unauthorized_client":
      throw new ToolError(
        "unauthorized",
        "Google rejected the OAuth client. Check its ID and secret on the Connectors page.",
      );
    default:
      throw new ToolError(
        "upstream",
        `Google's sign-in returned ${response.status}.`,
      );
  }
}

/** Ends a sign-in at Google. One that already ended counts as done. */
export async function revokeToken(token: string): Promise<void> {
  const response = await fetchGoogle(`${OAUTH}/revoke`, {
    method: "POST",
    body: new URLSearchParams({ token }),
  });
  if (response.ok) return;
  const body = z
    .object({ error: z.string() })
    .safeParse(await response.json().catch(() => undefined));
  if (body.data?.error === "invalid_token") return;
  throw new ToolError(
    "upstream",
    `Google did not end the sign-in (${response.status}).`,
  );
}

interface AccessToken {
  value: string;
  expiresAt: number;
  granted: Access[];
}

/** Access tokens last an hour. They stay in memory and are never saved. */
const accessTokens = new Map<string, Promise<AccessToken>>();

async function refresh(credentials: GoogleCredentials): Promise<AccessToken> {
  const token = await requestToken(credentials, {
    grant_type: "refresh_token",
    refresh_token: credentials.refreshToken,
  });
  return {
    value: token.access_token,
    expiresAt: Date.now() + token.expires_in * 1000 - EXPIRY_MARGIN_MS,
    granted: token.scope === undefined ? ALL_ACCESS : accessIn(token.scope),
  };
}

/** Calls made at the same time share one refresh. */
async function accessTokenFor(
  credentials: GoogleCredentials,
  rejected?: string,
): Promise<AccessToken> {
  const key = credentials.refreshToken;
  const pending = accessTokens.get(key);
  if (pending) {
    const saved = await pending;
    const isGood = saved.value !== rejected && saved.expiresAt > Date.now();
    if (isGood) return saved;
    // Someone else may have replaced it while this call waited.
    if (accessTokens.get(key) !== pending) return accessTokenFor(credentials);
  }
  const fresh = refresh(credentials);
  accessTokens.set(key, fresh);
  fresh.catch(() => accessTokens.delete(key));
  return fresh;
}

/** Everything counts as allowed when Google doesn't say. */
export async function grantedAccess(
  credentials: GoogleCredentials,
): Promise<Access[]> {
  return (await accessTokenFor(credentials)).granted;
}

function urlOf(base: string, { path, query = {} }: GoogleRequest): URL {
  const parts = path.map((part) => {
    // The two names that escaping leaves alone and a URL would act on.
    if (part === "" || part === "." || part === "..") {
      throw new ToolError("invalid_input", "That is not a valid ID.");
    }
    return encodeURIComponent(part);
  });
  const url = new URL(`${base}/${parts.join("/")}`);
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined) continue;
    for (const each of Array.isArray(value) ? value : [value]) {
      url.searchParams.append(name, String(each));
    }
  }
  return url;
}

/** Reads a body, stopping as soon as it passes the limit. */
async function readBytes(response: Response, maxBytes: number) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength;
      if (size > maxBytes) return undefined;
      chunks.push(chunk);
    }
  } catch (cause) {
    throw new ToolError("upstream", "Google stopped sending the file.", {
      cause,
    });
  }
  return Buffer.concat(chunks);
}

/** A client for the one kind of access that a tool needs. */
export function createGoogleClient(
  credentials: GoogleCredentials,
  access: Access,
): GoogleClient {
  /** Sends a request once, with a new access token if Google wants one. */
  async function sendOnce(
    request: GoogleRequest,
    timeoutMs: number,
  ): Promise<Response> {
    const { method = "GET", body } = request;
    const url = urlOf(ACCESS[access].base, request);
    let rejected: string | undefined;
    for (;;) {
      const token = await accessTokenFor(credentials, rejected);
      if (!token.granted.includes(access)) {
        throw new ToolError("unauthorized", notGranted(access));
      }
      const response = await fetchGoogle(url, {
        method,
        headers: {
          authorization: `Bearer ${token.value}`,
          ...(body !== undefined && { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return response;
      if (response.status !== 401 || rejected) {
        throw await errorFrom(response, access);
      }
      rejected = token.value;
    }
  }

  /** Tries again when that can help and can't do anything twice. */
  async function send(
    request: GoogleRequest,
    timeoutMs = TIMEOUT_MS,
  ): Promise<Response> {
    const { method = "GET", isRead = method === "GET" } = request;
    for (let attempt = 1; ; attempt++) {
      try {
        return await sendOnce(request, timeoutMs);
      } catch (error) {
        if (!(error instanceof ToolError)) throw error;
        const { code } = error;
        // Google turned these away before doing anything.
        const isLimit = code === "rate_limited";
        if (!isLimit && code !== "upstream") throw error;
        if (!isLimit && !isRead) throw withCaution(error);
        if (attempt === ATTEMPTS || isTimeout(error)) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }

  return {
    async json(request, schema) {
      return readJson(await send(request), schema);
    },
    async done(request) {
      await (await send(request)).body?.cancel();
    },
    async bytes(request, maxBytes, tooLarge) {
      const response = await send(request, FILE_TIMEOUT_MS);
      const bytes = await readBytes(response, maxBytes);
      if (!bytes) throw new ToolError("invalid_input", tooLarge);
      return bytes;
    },
  };
}
