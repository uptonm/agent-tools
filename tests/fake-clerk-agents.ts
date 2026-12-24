import { createHash, randomBytes } from "node:crypto";

/**
 * The part of Clerk that agents sign in with: two ways to introduce themselves,
 * the page where a user approves, and tokens that get replaced. Follows Clerk's
 * docs and API reference, and is as strict as they say it is.
 */

interface Client {
  id: string;
  name: string;
  redirectUris: string[];
  /** Its ID is the address of a document that describes it. */
  isDocument: boolean;
  hasConsentPage: boolean;
}

interface Grant {
  clientId: string;
  userId: string;
  resource: string | null;
  /** The one that works. Clerk replaces it at every use. */
  refreshToken: string;
}

interface Code {
  grant: Omit<Grant, "refreshToken">;
  redirectUri: string;
  challenge: string;
}

interface Options {
  issueToken(clientId: string, userId: string, audience?: string): string;
  /** Who is signed in to Clerk in this browser. */
  userOf(request: Request): string | undefined;
  /** Agents' own sites use the same certificate as the fake. */
  certificate: string;
}

const id = (prefix: string) => `${prefix}_${randomBytes(12).toString("hex")}`;
const refuse = (error: string, status = 400) =>
  Response.json({ error }, { status });

export function createFakeAgentSignIn({
  issueToken,
  userOf,
  certificate,
}: Options) {
  const clients = new Map<string, Client>();
  const codes = new Map<string, Code>();
  const grants = new Map<string, Grant>();
  /** What the owner turns on in Clerk's dashboard. All of it is off at first. */
  const settings = {
    registration: false,
    documents: false,
    audience: false,
  };

  async function readDocument(address: string): Promise<Client | undefined> {
    const response = await fetch(address, {
      tls: { ca: Bun.file(certificate) },
    });
    const document = await response.json();
    if (document.client_id !== address) return undefined;
    return {
      id: address,
      name: document.client_name,
      redirectUris: document.redirect_uris,
      isDocument: true,
      hasConsentPage: true,
    };
  }

  async function findClient(clientId: string): Promise<Client | undefined> {
    const known = clients.get(clientId);
    if (known || !settings.documents || !clientId.startsWith("https://")) {
      return known;
    }
    const client = await readDocument(clientId);
    if (client) clients.set(clientId, client);
    return client;
  }

  function sendBack(asked: URLSearchParams, issuer: string, answer: object) {
    const back = new URL(asked.get("redirect_uri") ?? "");
    const state = asked.get("state");
    const all = { ...answer, iss: issuer, ...(state && { state }) };
    for (const [key, value] of Object.entries(all)) {
      back.searchParams.set(key, value);
    }
    return new Response(null, {
      status: 303,
      headers: { location: `${back}` },
    });
  }

  function answerWithTokens(grant: Grant) {
    grant.refreshToken = id("ort");
    grants.set(grant.refreshToken, grant);
    const audience = settings.audience ? grant.resource : null;
    return Response.json({
      access_token: issueToken(
        grant.clientId,
        grant.userId,
        audience ?? undefined,
      ),
      token_type: "Bearer",
      expires_in: 86_400,
      refresh_token: grant.refreshToken,
      scope: "profile offline_access",
    });
  }

  const routes = {
    "/oauth/register": {
      async POST(request: Request) {
        if (!settings.registration) return refuse("access_denied", 422);
        const asked = await request.json();
        if (!asked.redirect_uris?.length) return refuse("invalid_redirect_uri");
        const client = {
          id: id("client"),
          name: asked.client_name,
          redirectUris: asked.redirect_uris,
          isDocument: false,
          hasConsentPage: true,
        };
        client.name ??= client.id;
        clients.set(client.id, client);
        return Response.json(
          { ...asked, client_id: client.id, client_name: client.name },
          { status: 201 },
        );
      },
    },
    "/oauth/authorize": async (request: Request) => {
      const { searchParams, origin } = new URL(request.url);
      const client = await findClient(searchParams.get("client_id") ?? "");
      if (!client) return refuse("invalid_client", 401);
      const redirectUri = searchParams.get("redirect_uri") ?? "";
      if (!client.redirectUris.includes(redirectUri)) {
        return refuse("invalid_request");
      }
      const isProven =
        searchParams.get("code_challenge") &&
        searchParams.get("code_challenge_method") === "S256";
      if (!isProven) {
        return sendBack(searchParams, origin, { error: "invalid_request" });
      }
      return Response.redirect(`${origin}/consent?${searchParams}`);
    },
    // Clerk's own page. It shows the name and the address, and asks every time.
    "/consent": {
      async GET(request: Request) {
        const { searchParams } = new URL(request.url);
        const client = clients.get(searchParams.get("client_id") ?? "");
        const back = new URL(searchParams.get("redirect_uri") ?? "");
        const page = `<h1>${Bun.escapeHTML(client?.name ?? "")} wants access</h1>
          <p>You will be redirected to ${back.host}</p>
          <form method="post">
            <button name="consented" value="false">Deny</button>
            <button name="consented" value="true">Allow</button></form>`;
        return new Response(page, { headers: { "content-type": "text/html" } });
      },
      async POST(request: Request) {
        const { searchParams, origin } = new URL(request.url);
        const userId = userOf(request);
        if (!userId) return refuse("login_required", 401);
        if ((await request.formData()).get("consented") !== "true") {
          return sendBack(searchParams, origin, { error: "access_denied" });
        }
        const code = id("code");
        codes.set(code, {
          grant: {
            clientId: searchParams.get("client_id") ?? "",
            userId,
            resource: searchParams.get("resource"),
          },
          redirectUri: searchParams.get("redirect_uri") ?? "",
          challenge: searchParams.get("code_challenge") ?? "",
        });
        return sendBack(searchParams, origin, { code });
      },
    },
  };

  /** Swaps a code or a refresh token for new tokens. */
  function exchange(form: FormData): Response {
    const sent = (name: string) => String(form.get(name) ?? "");
    if (sent("grant_type") === "authorization_code") {
      const code = codes.get(sent("code"));
      codes.delete(sent("code"));
      const isProven =
        createHash("sha256")
          .update(sent("code_verifier"))
          .digest("base64url") === code?.challenge;
      const isSame =
        code?.grant.clientId === sent("client_id") &&
        code.redirectUri === sent("redirect_uri");
      if (!code || !isProven || !isSame) return refuse("invalid_grant");
      if (form.has("resource") && sent("resource") !== code.grant.resource) {
        return refuse("invalid_target");
      }
      return answerWithTokens({ ...code.grant, refreshToken: "" });
    }
    const grant = grants.get(sent("refresh_token"));
    if (!grant || grant.clientId !== sent("client_id")) {
      return refuse("invalid_grant");
    }
    if (grant.refreshToken !== sent("refresh_token")) {
      // One that was already replaced. Clerk takes that for theft and ends it all.
      grant.refreshToken = "";
      return refuse("invalid_grant");
    }
    return answerWithTokens(grant);
  }

  /** What Clerk's Backend API answers when the hosted app looks up a client. */
  function listClients(query: URLSearchParams) {
    const wantsDocuments = query.get("client_id_metadata_document") === "true";
    const data = [...clients.values()]
      .filter((client) => client.isDocument === wantsDocuments)
      .filter(({ id: clientId, name }) => {
        const asked = query.get("name_query") ?? "";
        return clientId === asked || name.includes(asked);
      })
      .map((client) => ({
        object: "oauth_application",
        id: `oa_${client.id}`,
        client_id: client.id,
        name: client.name,
        redirect_uris: client.redirectUris,
        dynamically_registered: !client.isDocument,
        consent_screen_enabled: client.hasConsentPage,
        public: true,
      }));
    return { data, total_count: data.length };
  }

  return {
    settings,
    routes,
    exchange,
    listClients,
    /** What Clerk's own metadata says about it. */
    metadata: (origin: string) => ({
      authorization_endpoint: `${origin}/oauth/authorize`,
      ...(settings.registration && {
        registration_endpoint: `${origin}/oauth/register`,
      }),
      ...(settings.documents && {
        client_id_metadata_document_supported: true,
      }),
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_basic"],
      scopes_supported: ["openid", "profile", "email", "offline_access"],
      authorization_response_iss_parameter_supported: true,
    }),
    /** An app that the owner made by hand in Clerk's dashboard. */
    addClient(client: Partial<Client> & { id: string }) {
      clients.set(client.id, {
        name: client.id,
        redirectUris: ["https://agent.example/callback"],
        isDocument: false,
        hasConsentPage: true,
        ...client,
      });
    },
  };
}
