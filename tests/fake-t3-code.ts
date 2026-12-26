import { createHash, createHmac, randomBytes } from "node:crypto";
import { CHANGING } from "./fake-t3-code-changes";
import {
  ENVIRONMENT,
  linkTo,
  PROJECTS,
  PROVIDERS,
  THREADS,
  TOOLS,
} from "./fake-t3-code-data";
import { T3_CODE } from "./fake-t3-code-route";

/**
 * Stands in for a T3 Code with T3 Connect on, at an address of its own. What
 * it answers and refuses is copied from T3 Code 0.1.17, from the files that
 * each part names: https://github.com/pingdotgg/t3code/tree/v0.1.17/apps/server/src
 */

export { T3_CODE };
/** What T3 Code copies for its user. */
export const T3_CODE_ADDRESS = `${T3_CODE}/mcp`;

export type Access =
  | "read-only"
  | "approval-required"
  | "auto-accept-edits"
  | "auto"
  | "full-access";

const SESSION_SECONDS = 30 * 24 * 60 * 60;
const CODE_MS = 60_000;

/** packages/contracts/src/auth.ts, `mcpClientScopes` */
const scopesOf = (access: Access) => {
  if (access === "read-only") return "orchestration:read";
  const usual = "orchestration:read orchestration:operate";
  return access === "full-access"
    ? `${usual} settings:write source-control:write`
    : usual;
};

interface Code {
  clientId: string;
  redirectUri: string;
  challenge: string;
  access: Access;
  until: number;
}
interface Session {
  access: Access;
  until: number;
}

const json = (body: unknown, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  });

const newState = () => ({
  environment: ENVIRONMENT,
  codes: new Map<string, Code>(),
  sessions: new Map<string, Session>(),
  threads: structuredClone(THREADS),
  /** Every request that came in: `POST /mcp`. */
  asked: [] as string[],
  /** What each of T3 Code's tools was asked with. */
  used: [] as { tool: string; input: Record<string, unknown> }[],
  /** What the site sent along. */
  headers: [] as Record<string, string>[],
  /** Answers in place of T3 Code, until it returns undefined. */
  instead: undefined as
    | ((
        path: string,
        request: Request,
      ) => Response | Promise<Response | undefined> | undefined)
    | undefined,
  /** Answers as an event, after one about the progress. */
  asEvents: false,
  /** Does what changes something, and then nobody hears of it. */
  losesAnswers: false,
  /** The answers to what was sent or stopped, by the ID that a repeat has too. */
  sent: new Map<string, unknown>(),
  providers: PROVIDERS as readonly {
    providerInstanceId: string;
    models: readonly { id: string }[];
    runtimeModes?: readonly string[];
    constraints?: readonly string[];
  }[],
  links: [] as {
    environmentId: string;
    label: string;
    status: "reachable" | "unreachable" | "expired";
    access: Access;
  }[],
  linkTo,
  hasProject: (projectId: string) =>
    PROJECTS.some(({ id }) => id === projectId),
  key: randomBytes(32),
});
export type FakeState = ReturnType<typeof newState>;

/** auth/McpOAuth.ts: the client's ID says who it is, signed. Nothing is kept. */
function clientIdOf({ key }: FakeState, name: string, redirectUris: string[]) {
  const body = Buffer.from(
    JSON.stringify({ v: 1, n: name, r: redirectUris }),
  ).toString("base64url");
  const signature = createHmac("sha256", key)
    .update(`mcp-client-id.${body}`)
    .digest("base64url");
  return `${body}.${signature}`;
}

function clientOf(state: FakeState, clientId: string) {
  const [body = ""] = clientId.split(".");
  try {
    const { n, r } = JSON.parse(Buffer.from(body, "base64url").toString());
    if (clientIdOf(state, n, r) !== clientId) return undefined;
    return { name: String(n), redirectUris: r as string[] };
  } catch {
    return undefined;
  }
}

/** auth/McpOAuth.ts, `register` and auth/mcpOAuthHttp.ts */
async function register(state: FakeState, request: Request) {
  const { client_name, redirect_uris = [] } = await request.json();
  const isAllowed = (uri: string) =>
    /^https:|^http:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(uri);
  if (redirect_uris.length === 0 || !redirect_uris.every(isAllowed)) {
    return json(
      {
        error: "invalid_redirect_uri",
        error_description:
          "Redirect URIs must be https, or http on localhost, 127.0.0.1 or [::1].",
      },
      400,
    );
  }
  return json(
    {
      client_id: clientIdOf(state, client_name, redirect_uris),
      client_name,
      redirect_uris,
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201,
  );
}

/** auth/McpOAuth.ts, `exchangeCode` */
async function exchange(state: FakeState, request: Request) {
  const sent = Object.fromEntries(new URLSearchParams(await request.text()));
  const refuse = (error: string, error_description: string) =>
    json({ error, error_description }, 400);
  if (sent.grant_type !== "authorization_code") {
    return refuse(
      "unsupported_grant_type",
      "Only authorization_code is supported.",
    );
  }
  const { code, redirect_uri, client_id, code_verifier } = sent;
  if (!code || !redirect_uri || !client_id || !code_verifier) {
    return refuse(
      "invalid_request",
      "code, redirect_uri, client_id and code_verifier are required.",
    );
  }
  if (!clientOf(state, client_id)) {
    return refuse("invalid_client", "The client is unknown.");
  }
  const pending = state.codes.get(code);
  // Spent, even when it's refused for something else.
  state.codes.delete(code);
  const challenge = createHash("sha256")
    .update(code_verifier)
    .digest("base64url");
  if (
    !pending ||
    pending.until <= Date.now() ||
    pending.clientId !== client_id ||
    pending.redirectUri !== redirect_uri ||
    (sent.resource !== undefined && sent.resource !== T3_CODE_ADDRESS) ||
    pending.challenge !== challenge
  ) {
    return refuse(
      "invalid_grant",
      "The authorization code is invalid or expired.",
    );
  }
  const access_token = `t3-${randomBytes(24).toString("base64url")}`;
  state.sessions.set(access_token, {
    access: pending.access,
    until: Date.now() + SESSION_SECONDS * 1000,
  });
  return json({
    access_token,
    token_type: "Bearer",
    expires_in: SESSION_SECONDS,
    scope: scopesOf(pending.access),
  });
}

const rpcError = (status: number, code: number, message: string) =>
  json({ jsonrpc: "2.0", id: null, error: { code, message } }, status);

/** mcp/McpHttpServer.ts, and what the library under it checks: McpServer.ts and mcpRuntime.ts of `effect` 4.2.0 */
async function answerCall(state: FakeState, request: Request) {
  const { headers } = request;
  if (headers.has("origin")) return new Response(null, { status: 403 });
  const token = headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const session = state.sessions.get(token);
  if (!session || session.until <= Date.now()) {
    return json(
      {
        error: "invalid_mcp_credential",
        message: "A valid T3 Code MCP credential is required.",
      },
      401,
      {
        "www-authenticate": `Bearer resource_metadata="${T3_CODE}/.well-known/oauth-protected-resource/mcp"${token && ', error="invalid_token"'}`,
      },
    );
  }
  if (headers.get("content-type") !== "application/json") {
    return rpcError(415, -32600, "Content-Type must be application/json");
  }
  const accept = headers.get("accept") ?? "";
  if (!/json/.test(accept) || !/event-stream/.test(accept)) {
    return rpcError(
      406,
      -32600,
      "Accept header must include both application/json and text/event-stream",
    );
  }
  const limit =
    session.access === "read-only" ? "approval-required" : session.access;
  const { method, params } = await request.json();
  const protocol = params._meta?.["io.modelcontextprotocol/protocolVersion"];
  if (headers.get("mcp-protocol-version") !== protocol) {
    return rpcError(
      400,
      -32020,
      "MCP-Protocol-Version header does not match request metadata",
    );
  }
  if (headers.get("mcp-method") !== method) {
    return rpcError(
      400,
      -32020,
      "Mcp-Method header does not match request method",
    );
  }
  if (headers.get("mcp-name") !== params.name) {
    return rpcError(
      400,
      -32020,
      "Mcp-Name header does not match request parameters",
    );
  }
  const tool = TOOLS[params.name];
  if (!tool) return rpcError(200, -32602, `Tool '${params.name}' not found`);
  const input = params.arguments ?? {};
  const unknown = Object.keys(input).filter((key) => !tool.takes.includes(key));
  if (unknown.length > 0) {
    return rpcError(
      200,
      -32602,
      `Unknown argument ${JSON.stringify(unknown[0])}. Accepted arguments: ${tool.takes.join(", ")}.`,
    );
  }
  state.used.push({ tool: params.name, input });
  const { failure, success } = tool.answer(input, {
    ...{ state, token, limit },
    access: session.access,
  });
  if (state.losesAnswers && CHANGING.includes(params.name)) {
    return new Response("", { status: 502 });
  }
  // McpServer.ts of `effect`: `failureResult` and `toolResultContent`.
  const result = failure
    ? {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              _tag: "OrchestratorMcpFailure",
              ...failure,
            }),
          },
        ],
        _meta: {
          "website.effect/toolError": {
            kind: "failure",
            tag: "OrchestratorMcpFailure",
          },
        },
      }
    : {
        isError: false,
        content: [{ type: "text", text: JSON.stringify(success) }],
        structuredContent: success,
      };
  const answer = { jsonrpc: "2.0", id: 1, result };
  if (!state.asEvents) return json(answer);
  const progress = {
    jsonrpc: "2.0",
    method: "notifications/progress",
    params: { progress: 1 },
  };
  return new Response(
    [progress, answer]
      .map((each) => `event: message\ndata: ${JSON.stringify(each)}\n\n`)
      .join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
}

async function answerAt(state: FakeState, path: string, request: Request) {
  switch (`${request.method} ${path}`) {
    // auth/McpOAuth.ts, `protectedResourceMetadata`
    case "GET /.well-known/oauth-protected-resource":
    case "GET /.well-known/oauth-protected-resource/mcp":
      return json({
        resource: T3_CODE_ADDRESS,
        authorization_servers: [T3_CODE],
        scopes_supported: ["orchestration:read", "orchestration:operate"],
        bearer_methods_supported: ["header"],
        resource_name: "T3 Code",
      });
    // auth/McpOAuth.ts, `authorizationServerMetadata`
    case "GET /.well-known/oauth-authorization-server":
      return json(authorizationServer());
    case "POST /oauth/mcp/register":
      return register(state, request);
    case "POST /oauth/mcp/token":
      return exchange(state, request);
    // Also for a token that it doesn't know.
    case "POST /oauth/mcp/revoke": {
      const sent = new URLSearchParams(await request.text());
      state.sessions.delete(sent.get("token") ?? "");
      return new Response(null, { status: 200 });
    }
    case "POST /mcp":
      return answerCall(state, request);
    default:
      return new Response("Not Found", { status: 404 });
  }
}

export const authorizationServer = () => ({
  issuer: T3_CODE,
  authorization_endpoint: `${T3_CODE}/oauth/mcp/authorize`,
  token_endpoint: `${T3_CODE}/oauth/mcp/token`,
  registration_endpoint: `${T3_CODE}/oauth/mcp/register`,
  revocation_endpoint: `${T3_CODE}/oauth/mcp/revoke`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: ["orchestration:read", "orchestration:operate"],
  authorization_response_iss_parameter_supported: true,
});

/** Only the server, for an app that runs in another process. `fake-t3-code-route.ts` sends that one's requests here. */
export function serveFakeT3Code() {
  const state = newState();
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname, search } = new URL(request.url);
      const path = pathname + search;
      state.asked.push(`${request.method} ${path}`);
      state.headers.push(Object.fromEntries(request.headers));
      return (
        (await state.instead?.(path, request)) ?? answerAt(state, path, request)
      );
    },
  });
  return {
    state,
    url: server.url.href,
    /** Approves on T3 Code's page, which checks all of it first. Returns where the browser goes then. */
    approve(page: URL, access: Access = "auto"): URL {
      const asked = Object.fromEntries(page.searchParams);
      const { client_id = "", redirect_uri = "", code_challenge = "" } = asked;
      const isRight =
        page.origin + page.pathname === `${T3_CODE}/oauth/mcp/authorize` &&
        asked.response_type === "code" &&
        asked.code_challenge_method === "S256" &&
        /^[\w-]{43}$/.test(code_challenge) &&
        asked.resource === T3_CODE_ADDRESS &&
        clientOf(state, client_id)?.redirectUris.includes(redirect_uri);
      if (!isRight) throw new Error("T3 Code refuses this sign-in link.");
      const code = randomBytes(32).toString("base64url");
      state.codes.set(code, {
        ...{ clientId: client_id, redirectUri: redirect_uri, access },
        challenge: code_challenge,
        until: Date.now() + CODE_MS,
      });
      const back = new URL(redirect_uri);
      back.searchParams.set("code", code);
      back.searchParams.set("state", asked.state ?? "");
      back.searchParams.set("iss", T3_CODE);
      return back;
    },
    /** A sign-in that's there already. */
    signIn(access: Access = "auto"): string {
      const token = `t3-${randomBytes(24).toString("base64url")}`;
      const until = Date.now() + SESSION_SECONDS * 1000;
      state.sessions.set(token, { access, until });
      return token;
    },
    stop: () => server.stop(true),
  };
}

/**
 * Starts it, and sends everything meant for its address there. Whatever else
 * is asked for on the web fails, so a test sees when something leaves for
 * another place.
 */
export function startFakeT3Code() {
  const { stop, ...fake } = serveFakeT3Code();
  const elsewhere: string[] = [];
  const realFetch = globalThis.fetch;
  const inits: RequestInit[] = [];
  const reroute = async (
    input: string | URL | Request,
    init: RequestInit = {},
  ) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin === T3_CODE) {
      inits.push(init);
      return realFetch(new URL(url.pathname + url.search, fake.url), init);
    }
    if (url.protocol !== "https:") return realFetch(input, init);
    elsewhere.push(url.href);
    throw new TypeError("fetch failed");
  };
  globalThis.fetch = Object.assign(reroute, realFetch);

  return {
    ...fake,
    /** What was asked for at any other address on the web. */
    elsewhere,
    /** How each request was sent. */
    inits,
    stop() {
      globalThis.fetch = realFetch;
      return stop();
    },
  };
}
