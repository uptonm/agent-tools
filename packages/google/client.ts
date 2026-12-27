import {
  AppRefused,
  pathPart,
  requestJson,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { type Access, accessIn } from "./access";
import { errorFrom, NoAnswer, SignInRefused } from "./errors";

/** Talks to Google's APIs and its sign-in. Its servers for agents have a client of their own, in `servers`. */

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
/** Where each kind of access has its API. */
const BASES = {
  gmail: GMAIL,
  gmailSettings: GMAIL,
  calendar: "https://www.googleapis.com/calendar/v3",
  drive: "https://www.googleapis.com/drive/v3",
} satisfies Partial<Record<Access, string>>;
/** The kinds of access that today's tools use. Newer ones go through `servers`. */
export type ApiAccess = keyof typeof BASES;

const OAUTH = "https://oauth2.googleapis.com";
const TIMEOUT_MS = 15_000;
const FILE_TIMEOUT_MS = 25_000;
const ATTEMPTS = 3;

/** What identifies this server to Google. */
export interface GoogleApp {
  clientId: string;
  clientSecret: string;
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

export async function fetchGoogle(url: URL, init: RequestInit) {
  try {
    return await fetch(url, init);
  } catch (cause) {
    throw new NoAnswer("Google did not answer.", { cause });
  }
}

/** After a timeout there is no time left to try again. */
export const isTimeout = ({ cause }: ToolError) =>
  cause instanceof Error && cause.name === "TimeoutError";

/** For when nobody knows whether a change went through. */
export const withCaution = ({ code, message, cause }: ToolError) =>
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

function explainOAuth(body: unknown): ToolError | undefined {
  const refusal = z.object({ error: z.string() }).safeParse(body);
  switch (refusal.data?.error) {
    case "invalid_grant":
    case "invalid_token":
      return new SignInRefused();
    case "invalid_client":
      return new AppRefused(
        "Google rejected this server's client ID or secret. The owner replaces them where it's deployed.",
      );
    // The ID and secret are right, but the app may not do this.
    case "unauthorized_client":
      return new ToolError(
        "unauthorized",
        "Google doesn't let this server's app do that. The owner checks its settings at Google.",
      );
    default:
      return undefined;
  }
}

/** Asking again is safe for all of these, so they count as reads. */
const askOAuth = <Schema extends z.ZodType>(
  path: "token" | "tokeninfo" | "revoke",
  form: Record<string, string>,
  response: Schema,
) =>
  requestJson({
    url: `${OAUTH}/${path}`,
    headers: {},
    body: new URLSearchParams(form),
    effect: "read",
    explain: explainOAuth,
    response,
  });

/** Asks for tokens, with either a code from Google's page or a refresh token. */
export const requestTokens = (
  { clientId, clientSecret }: GoogleApp,
  grant: Record<string, string>,
) =>
  askOAuth(
    "token",
    { client_id: clientId, client_secret: clientSecret, ...grant },
    tokenSchema,
  );

async function ignoreRefusal(asking: Promise<unknown>): Promise<void> {
  try {
    await asking;
  } catch (error) {
    if (!(error instanceof SignInRefused)) throw error;
  }
}

/** Google looks at the client before the token, so it only refuses a made-up token to a client it knows. */
export const checkApp = (app: GoogleApp): Promise<void> =>
  ignoreRefusal(
    requestTokens(app, { grant_type: "refresh_token", refresh_token: "none" }),
  );

/** Ends a sign-in at Google. One that already ended counts as done. */
export const revokeToken = (token: string): Promise<void> =>
  ignoreRefusal(askOAuth("revoke", { token }, z.unknown()));

/** What the user allowed. Each kind of access has its own box on Google's page. */
export async function grantedAccess(accessToken: string): Promise<Access[]> {
  return accessIn(await grantedScopes(accessToken));
}

export async function grantedScopes(accessToken: string): Promise<string> {
  const { scope } = await askOAuth(
    "tokeninfo",
    { access_token: accessToken },
    z.object({ scope: z.string() }),
  );
  return scope;
}

function urlOf(base: string, { path, query = {} }: GoogleRequest): URL {
  const url = new URL(`${base}/${path.map(pathPart).join("/")}`);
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
  accessToken: string,
  access: ApiAccess,
): GoogleClient {
  async function sendOnce(
    request: GoogleRequest,
    timeoutMs: number,
  ): Promise<Response> {
    const { method = "GET", body } = request;
    const response = await fetchGoogle(urlOf(BASES[access], request), {
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return response;
    throw await errorFrom(response, access);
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
