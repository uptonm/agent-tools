import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { join } from "node:path";
import { createFakeAgentSignIn } from "./fake-clerk-agents";

/**
 * Stands in for Clerk's servers, so the real Clerk SDK and the real CLI run
 * against it. Follows Clerk's device flow docs. Everyone is `OWNER` unless a
 * test says otherwise. Agents sign in with `fake-clerk-agents.ts`.
 */
export const OWNER = "user_owner";
/** Who the owner is at a production instance. Tests that sign in as OWNER sign in as this there. */
export const CLERK_OWNER = "user_owner_in_production";
/** The host name that the hosted app is told it's live on, in a zone of the fake Cloudflare's. */
export const APP_HOST = "tools.example.com";
export const CLI_CLIENT_ID = "fake-cli-client";
export const SECRET_KEY = "sk_live_fake";

interface Attempt {
  userCode: string;
  clientId: string;
  state: "pending" | "denied" | "expired" | { approvedBy: string };
}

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
}

interface InstanceOptions {
  /** Clerk's kind of instance for trying things out. */
  isDevelopment?: boolean;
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
  { isDevelopment = false }: InstanceOptions = {},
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
  let isDown = false;
  const attempts = new Map<string, Attempt>();
  const opaqueTokens = new Map<
    string,
    { clientId: string; userId: string; audience?: string }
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
    { format = "jwt", audience, expiresIn = 86_400, ...odd }: TokenOptions = {},
  ): string {
    if (format === "opaque") {
      const token = `oat_${randomBytes(16).toString("hex")}`;
      opaqueTokens.set(token, { clientId, userId: idHere(userId), audience });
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
      },
      odd.isFromStranger ? strangerKey : privateKey,
    );
  }

  function decide(userCode: string, state: Attempt["state"]): void {
    const found = [...attempts.values()].find(
      (attempt) => attempt.userCode === userCode,
    );
    if (!found) throw new Error(`No sign-in is waiting on ${userCode}.`);
    found.state = state;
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
  ): string[] {
    const session = signJwt(
      // The category marks a session, as opposed to a token for a machine.
      { typ: "JWT", cat: "cl_B7d4PD111AAA" },
      { sub: idHere(userId), sid: "sess_fake", ...(site && { azp: site }) },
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

  // What Clerk serves to browsers and to the CLI.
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
  // To Clerk, the CLI is an app like the others.
  agents.addClient({ id: CLI_CLIENT_ID, name: "Agent Tools CLI" });
  const clerk = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    tls: { key: Bun.file(key), cert: Bun.file(cert) },
    routes: {
      "/.well-known/oauth-authorization-server": ({ url }) => {
        const { origin } = new URL(url);
        return Response.json({
          issuer: origin,
          device_authorization_endpoint: `${origin}/oauth/device_authorization`,
          token_endpoint: `${origin}/oauth/token`,
          ...agents.metadata(origin),
        });
      },
      "/.well-known/jwks.json": () => Response.json(publicKeys()),
      ...agents.routes,
      "/oauth/device_authorization": {
        async POST(request) {
          const clientId = (await request.formData()).get("client_id");
          if (clientId !== CLI_CLIENT_ID) {
            return Response.json({ error: "invalid_client" }, { status: 401 });
          }
          const deviceCode = randomBytes(16).toString("hex");
          const half = () => randomBytes(2).toString("hex").toUpperCase();
          const userCode = `${half()}-${half()}`;
          attempts.set(deviceCode, { userCode, clientId, state: "pending" });
          const page = `${new URL(request.url).origin}/device`;
          return Response.json({
            device_code: deviceCode,
            user_code: userCode,
            verification_uri: page,
            verification_uri_complete: `${page}?user_code=${userCode}`,
            expires_in: 600,
            // Clerk says 5. Shorter here, to keep the tests quick.
            interval: 0.1,
          });
        },
      },
      "/oauth/token": {
        async POST(request) {
          const form = await request.formData();
          if (!form.has("device_code")) return agents.exchange(form);
          const code = String(form.get("device_code"));
          const attempt = attempts.get(code);
          const refuse = (error: string) =>
            Response.json({ error }, { status: 400 });
          if (!attempt) return refuse("invalid_grant");
          const { state, clientId } = attempt;
          if (state === "pending") return refuse("authorization_pending");
          attempts.delete(code);
          if (state === "denied") return refuse("access_denied");
          if (state === "expired") return refuse("expired_token");
          return Response.json({
            access_token: issueToken(clientId, state.approvedBy),
            token_type: "Bearer",
            expires_in: 86_400,
            scope: "profile",
          });
        },
      },
      "/device": {
        GET(request) {
          const code = new URL(request.url).searchParams.get("user_code");
          return new Response(
            `<h1>Fake Clerk, for local testing</h1><form method="post">
              <input name="code" value="${Bun.escapeHTML(code ?? "")}">
              <button name="state" value="approve">Approve</button>
              <button name="state" value="deny">Deny</button></form>`,
            { headers: { "content-type": "text/html" } },
          );
        },
        async POST(request) {
          const form = await request.formData();
          const isApproved = form.get("state") === "approve";
          decide(
            String(form.get("code")),
            isApproved ? { approvedBy: OWNER } : "denied",
          );
          return new Response(isApproved ? "Approved" : "Denied");
        },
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
      if (isDown) return reply({ errors: [] }, 500);
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === "/v1/oauth_applications") {
        return reply(agents.listClients(searchParams));
      }
      if (pathname === "/v1/jwks") {
        return reply(publicKeys());
      }
      if (pathname === `/v1/users/${idHere(OWNER)}`) {
        return reply({ object: "user", id: idHere(OWNER) });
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
    decide,
    sessionCookies,
    agents,
    /** Makes Clerk's API fail, or work again. */
    setDown(value: boolean) {
      isDown = value;
    },
    async stop() {
      await Promise.all([clerk.stop(true), backend.stop(true)]);
    },
  };
}
