import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { join } from "node:path";
import { createFakeAgentSignIn } from "./fake-clerk-agents";

/**
 * Stands in for Clerk's servers, so the real Clerk SDK runs against it.
 * Everyone is `OWNER` unless a test says otherwise. Agents sign in with
 * `fake-clerk-agents.ts`.
 */
export const OWNER = "user_owner";
/** Who the owner is at a production instance. Tests that sign in as OWNER sign in as this there. */
export const CLERK_OWNER = "user_owner_in_production";
/** The host name that the hosted app is told it's live on, in a zone of the fake Cloudflare's. */
export const APP_HOST = "tools.example.com";
/** What CLIs up to v29 signed in with. */
export const CLI_CLIENT_ID = "fake-cli-client";
export const SECRET_KEY = "sk_live_fake";

interface TokenOptions {
  format?: "jwt" | "opaque";
  /** The address it's for. Clerk leaves it out when the client didn't say. */
  audience?: string;
  /** In seconds. */
  expiresIn?: number;
  /** Signed by another instance of Clerk. */
  isFromStranger?: boolean;
  /** Signed with a key that the hosted app has to ask Clerk for. */
  hasNewKeyId?: boolean;
  /** What else it says, such as who uses it in the user's name. */
  claims?: Record<string, unknown>;
}

export interface SessionOptions {
  /** What else it says. Clerk's marks are among it: `act` and `agt`. */
  claims?: Record<string, unknown>;
  /**
   * Made from one of the instance's JWT templates, for another service. Clerk
   * signs it with the same key, and leaves out what belongs to the session.
   * https://clerk.com/docs/guides/sessions/jwt-templates#default-claims
   */
  isFromTemplate?: boolean;
}

interface InstanceOptions {
  /** Clerk's kind of instance for trying things out. */
  isDevelopment?: boolean;
  /** Builds shared by sequential CI fixtures contain this frontend address. */
  port?: number;
}

const base64url = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** For the fakes whose address is always https, so the CLI needs a certificate to trust. */
export function createCertificate(folder: string) {
  const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
  const { exitCode, stderr } = Bun.spawnSync(
    `openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=fake-clerk
      -addext subjectAltName=IP:127.0.0.1,DNS:localhost,DNS:release-assets.githubusercontent.com -keyout ${key} -out ${cert}`.split(
      /\s+/,
    ),
  );
  if (exitCode !== 0) throw new Error(stderr.toString());
  return { key, cert };
}

export function startFakeClerk(
  folder: string,
  { isDevelopment = false, port = 0 }: InstanceOptions = {},
) {
  /** An instance has IDs of its own, so the same person has another one at each. */
  const idHere = (userId: string) =>
    userId === OWNER && !isDevelopment ? CLERK_OWNER : userId;
  const secretKeys = {
    CLERK_SECRET_KEY: SECRET_KEY,
    CLERK_DEVELOPMENT_SECRET_KEY: "sk_test_fake",
  };
  const secretKey = isDevelopment
    ? secretKeys.CLERK_DEVELOPMENT_SECRET_KEY
    : secretKeys.CLERK_SECRET_KEY;
  let wrongKeys = 0;
  const kid = isDevelopment ? "ins_development" : "ins_production";
  const newKeys = () => generateKeyPairSync("rsa", { modulusLength: 2048 });
  const { publicKey, privateKey } = newKeys();
  const strangerKey = newKeys().privateKey;
  /** How many more answers it gives before it's down. */
  let answersLeft = Number.POSITIVE_INFINITY;
  const opaqueTokens = new Map<
    string,
    {
      clientId: string;
      userId: string;
      audience?: string;
      claims?: Record<string, unknown>;
    }
  >();

  function signJwt(header: object, claims: object, key = privateKey): string {
    const now = Math.floor(Date.now() / 1000);
    const unsigned = [
      { alg: "RS256", kid, ...header },
      {
        iss: clerk.url.origin,
        iat: now - 5,
        nbf: now - 5,
        exp: now + 3600,
        ...claims,
      },
    ]
      .map(base64url)
      .join(".");
    const signature = sign("sha256", Buffer.from(unsigned), key);
    return `${unsigned}.${signature.toString("base64url")}`;
  }

  /** Clerk issues JWTs unless the app is set to opaque tokens. */
  function issueToken(
    clientId: string,
    userId: string,
    {
      format = "jwt",
      audience,
      expiresIn = 86_400,
      claims,
      ...odd
    }: TokenOptions = {},
  ): string {
    if (format === "opaque") {
      const token = `oat_${randomBytes(16).toString("hex")}`;
      const grant = { clientId, userId: idHere(userId), audience, claims };
      opaqueTokens.set(token, grant);
      return token;
    }
    return signJwt(
      { typ: "at+jwt", ...(odd.hasNewKeyId && { kid: "new" }) },
      {
        sub: idHere(userId),
        client_id: clientId,
        scope: "profile",
        jti: `oat_${randomBytes(8).toString("hex")}`,
        exp: Math.floor(Date.now() / 1000) + expiresIn,
        ...(audience && { aud: audience }),
        ...claims,
      },
      odd.isFromStranger ? strangerKey : privateKey,
    );
  }

  /** Tells an app who signed in, if it asked for that. Clerk signs it with the key of its sessions. */
  const issueIdToken = (clientId: string, userId: string) =>
    signJwt({ typ: "JWT" }, { sub: idHere(userId), aud: clientId });

  /**
   * The cookies Clerk sets in a browser that signed in, at the hosted app unless
   * `site` says where. Null when the browser didn't tell Clerk.
   */
  function sessionCookies(
    userId: string,
    site: string | null = `https://${APP_HOST}`,
    { claims, isFromTemplate }: SessionOptions = {},
  ): string[] {
    const session = signJwt(
      // The category marks a session, as opposed to a token for a machine.
      { typ: "JWT", cat: `cl_B7d4PD${isFromTemplate ? "222" : "111"}AAA` },
      {
        sub: idHere(userId),
        ...(!isFromTemplate && { sid: "sess_fake" }),
        ...(site && { azp: site }),
        ...claims,
      },
    );
    return [
      `__session=${session}`,
      "__client_uat=1",
      ...(isDevelopment ? ["__clerk_db_jwt=fake"] : []),
    ];
  }

  const publicKeys = () => ({
    keys: [
      { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" },
    ],
  });

  // What Clerk serves to browsers and agents.
  const { key, cert } = createCertificate(folder);
  const agents = createFakeAgentSignIn({
    issueToken: (clientId, userId, audience) =>
      issueToken(clientId, userId, { audience }),
    userOf(request) {
      const cookies = request.headers.get("cookie") ?? "";
      const [, claims] = cookies.match(/__session=[^.]+\.([^.]+)/) ?? [];
      return claims && JSON.parse(atob(claims)).sub;
    },
    certificate: cert,
  });
  // To Clerk, that was an app like the others.
  agents.addClient({ id: CLI_CLIENT_ID, name: "Agent Tools CLI" });
  const clerk = Bun.serve({
    hostname: "127.0.0.1",
    port,
    tls: { key: Bun.file(key), cert: Bun.file(cert) },
    routes: {
      "/.well-known/oauth-authorization-server": ({ url }) => {
        const { origin } = new URL(url);
        return Response.json({
          issuer: origin,
          token_endpoint: `${origin}/oauth/token`,
          ...agents.metadata(origin),
        });
      },
      "/.well-known/jwks.json": () => Response.json(publicKeys()),
      ...agents.routes,
      "/oauth/token": {
        POST: async (request) => agents.exchange(await request.formData()),
      },
      // Browsers share cookies between ports, so on localhost these also reach the app.
      "/sign-in": (request) => {
        const back = new URL(request.url).searchParams.get("redirect_url");
        const headers = new Headers({ location: back ?? "/" });
        for (const cookie of sessionCookies(OWNER)) {
          headers.append("set-cookie", `${cookie}; Path=/`);
        }
        return new Response(null, { status: 302, headers });
      },
    },
    fetch: () => new Response("Not found", { status: 404 }),
  });

  // What Clerk serves to the hosted app, which proves itself with the secret key.
  // The SDK only parses this exact content type, without Bun's charset.
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  const backend = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if (request.headers.get("authorization") !== `Bearer ${secretKey}`) {
        wrongKeys++;
        return reply({ errors: [{ code: "clerk_key_invalid" }] }, 401);
      }
      if (answersLeft <= 0) return reply({ errors: [] }, 500);
      answersLeft--;
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === "/v1/oauth_applications") {
        return reply(agents.listClients(searchParams));
      }
      if (pathname === "/v1/jwks") {
        return reply(publicKeys());
      }
      if (pathname === `/v1/users/${idHere(OWNER)}`) {
        return reply({
          object: "user",
          id: idHere(OWNER),
          email_addresses: [
            {
              object: "email_address",
              id: "idn_test",
              email_address: "owner@example.com",
            },
          ],
          external_accounts: [],
          saml_accounts: [],
          enterprise_accounts: [],
        });
      }
      if (pathname.startsWith("/v1/users/")) {
        return reply({ errors: [{ code: "resource_not_found" }] }, 404);
      }
      if (pathname === "/oauth_applications/access_tokens/verify") {
        const { access_token } = await request.json();
        const grant = opaqueTokens.get(access_token);
        if (grant) {
          return reply({
            object: "clerk_idp_oauth_access_token",
            id: "oat_fake",
            client_id: grant.clientId,
            subject: grant.userId,
            ...(grant.audience && { aud: [grant.audience] }),
            ...grant.claims,
            scopes: ["profile"],
            revoked: false,
            expired: false,
          });
        }
      }
      return reply({ errors: [] }, 404);
    },
  });

  return {
    certificate: cert,
    /** For the other https servers that a test needs. */
    tls: { key: Bun.file(key), cert: Bun.file(cert) },
    issuer: clerk.url.origin,
    /** How often the hosted app came with a key that isn't this instance's. */
    wrongKeys: () => wrongKeys,
    env: {
      CLERK_API_URL: backend.url.origin,
      // Vercel has both. So a move between the instances changes no secret.
      ...secretKeys,
      CLERK_CLI_CLIENT_ID: CLI_CLIENT_ID,
      OWNER_USER_ID: OWNER,
      ...(isDevelopment ? {} : { CLERK_OWNER_ID: CLERK_OWNER }),
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: `pk_${isDevelopment ? "test" : "live"}_${btoa(`${clerk.url.host}$`).replace(/=+$/, "")}`,
      NEXT_PUBLIC_CLERK_SIGN_IN_URL: `https://localhost:${clerk.port}/sign-in`,
      NEXT_PUBLIC_CLERK_TELEMETRY_DISABLED: "1",
    },
    issueToken,
    issueIdToken,
    sessionCookies,
    agents,
    /** Makes Clerk's API fail, or work again. */
    setDown(value: boolean, afterAnswers = 0) {
      answersLeft = value ? afterAnswers : Number.POSITIVE_INFINITY;
    },
    async stop() {
      await Promise.all([clerk.stop(true), backend.stop(true)]);
    },
  };
}
