import { createHash, randomBytes } from "node:crypto";
import {
  type Connector,
  type OAuthClient,
  type Tokens,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";

/** A made-up service with OAuth, as strict as they come, and a connector for it. */

const APP = { clientId: "client-1", clientSecret: "client-secret-1" };
const token = () => randomBytes(12).toString("hex");

const tokensSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number(),
});

/** Every refresh token works once. Using one again ends the sign-in, as RFC 9700 advises. */
export function startFakeOAuth() {
  const codes = new Map<string, { challenge: string; redirectUri: string }>();
  const state = {
    access: new Set<string>(),
    refresh: new Set<string>(),
    /** How many times each step was asked for. */
    asked: { token: 0, refresh: 0, revoke: 0 },
    isDown: false,
    /** Whether a refresh gives a new refresh token. */
    rotates: true,
    expiresIn: 3600,
    delayMs: 0,
  };
  const refuse = (error: string) => Response.json({ error }, { status: 400 });

  function give(withRefresh: boolean) {
    const access_token = `access-${token()}`;
    state.access.add(access_token);
    const refresh_token = withRefresh ? `refresh-${token()}` : undefined;
    if (refresh_token) state.refresh.add(refresh_token);
    return Response.json({
      access_token,
      refresh_token,
      expires_in: state.expiresIn,
    });
  }

  const server = Bun.serve({
    port: 0,
    routes: {
      "/token": async (request) => {
        const sent = Object.fromEntries(
          new URLSearchParams(await request.text()),
        );
        const isRefresh = sent.grant_type === "refresh_token";
        state.asked[isRefresh ? "refresh" : "token"] += 1;
        await Bun.sleep(state.delayMs);
        if (state.isDown) return new Response("", { status: 503 });
        // An app that the server knows, or an address that identifies itself.
        const isKnown = sent.client_secret
          ? sent.client_id === APP.clientId &&
            sent.client_secret === APP.clientSecret
          : sent.client_id === "https://tools.example.com";
        if (!isKnown) return refuse("invalid_client");
        if (isRefresh) {
          const old = sent.refresh_token ?? "";
          if (!state.refresh.has(old)) {
            state.access.clear();
            state.refresh.clear();
            return refuse("invalid_grant");
          }
          if (state.rotates) state.refresh.delete(old);
          return give(state.rotates);
        }
        const code = codes.get(sent.code ?? "");
        codes.delete(sent.code ?? "");
        const challenge = createHash("sha256")
          .update(sent.code_verifier ?? "")
          .digest("base64url");
        if (
          code?.challenge !== challenge ||
          code.redirectUri !== sent.redirect_uri
        ) {
          return refuse("invalid_grant");
        }
        return give(true);
      },
      "/revoke": async () => {
        state.asked.revoke += 1;
        if (state.isDown) return new Response("", { status: 503 });
        state.access.clear();
        state.refresh.clear();
        return new Response();
      },
    },
  });

  return {
    ...{ state, app: APP, url: server.url.origin },
    /** The user says yes on the service's page. Returns the code it sends back. */
    approve(page: URL): string {
      const code = token();
      codes.set(code, {
        challenge: page.searchParams.get("code_challenge") ?? "",
        redirectUri: page.searchParams.get("redirect_uri") ?? "",
      });
      return code;
    },
    stop: () => server.stop(true),
  };
}

const base = {
  label: "Example",
  runsOn: "hosted",
  tools: [],
  status: async () => ({}),
} as const;

const field = { kind: "setting", required: true, help: "" } as const;

/** Asks for tokens at `address`, as `client`. */
async function ask(address: string, body: Record<string, string>) {
  const response = await fetch(`${address}/token`, {
    method: "POST",
    body: new URLSearchParams(body),
  });
  if (response.status === 400) {
    throw new ToolError("unauthorized", "Connect Example again.");
  }
  if (!response.ok) throw new ToolError("upstream", "Example is down.");
  const tokens = tokensSchema.parse(await response.json());
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresIn: tokens.expires_in,
  } satisfies Tokens;
}

/** `where` and `who` say what differs between a cloud service and a user's own server. */
function createConnection(
  where: (client: OAuthClient) => string,
  who: (client: OAuthClient) => Record<string, string>,
) {
  return {
    kind: "oauth",
    signInPage: (client, { state, challenge }) =>
      `${where(client)}/authorize?${new URLSearchParams({
        client_id: who(client).client_id ?? "",
        redirect_uri: client.redirectUri,
        state,
        code_challenge: challenge,
      })}`,
    async exchange(client, { code, issuer, verifier }) {
      if (issuer !== undefined && issuer !== where(client)) {
        throw new ToolError("unauthorized", "Someone else sent this code.");
      }
      return ask(where(client), {
        ...who(client),
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri: client.redirectUri,
      });
    },
    refresh: (client, refreshToken) =>
      ask(where(client), {
        ...who(client),
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    async revoke(client) {
      const { ok } = await fetch(`${where(client)}/revoke`, { method: "POST" });
      if (!ok) throw new ToolError("upstream", "Example is down.");
    },
  } satisfies Connector["connection"];
}

/** Like Linear: the server has an app there, with a secret. */
export const createCloudConnector = (url: string): Connector => ({
  ...base,
  service: "linear",
  fields: { team: { ...field, label: "team", required: false } },
  connection: {
    ...createConnection(
      () => url,
      ({ app }) => ({
        client_id: app.clientId ?? "",
        client_secret: app.clientSecret ?? "",
      }),
    ),
    oldFields: ["apiKey"],
    app: {
      fields: {
        clientId: { ...field, label: "client ID" },
        clientSecret: { ...field, label: "client secret", kind: "secret" },
      },
      forTools: ["clientId"],
      steps: ({ connected }) => [
        { text: "Make the app.", copy: connected, hasSecret: false },
      ],
      check: async () => {},
    },
  },
});

/** Like Home Assistant: the user's own server, which knows its clients by address and has no secret. */
export const createOwnServerConnector = (): Connector => ({
  ...base,
  service: "assistant",
  fields: { address: { ...field, label: "address", isAddress: true } },
  connection: createConnection(
    ({ settings }) => settings.address ?? "",
    ({ redirectUri }) => ({ client_id: new URL(redirectUri).origin }),
  ),
});
