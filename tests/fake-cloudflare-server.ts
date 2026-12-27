import { createHash, randomBytes } from "node:crypto";
import {
  ACCOUNT,
  createApplications,
  createPolicies,
  createRecords,
  createRoutes,
  createServiceTokens,
  createTunnels,
  createZones,
  type FakeRecord,
} from "./fake-cloudflare-data";
import { createSetup } from "./fake-cloudflare-setup";
import { answerAnalytics, createSiteRoutes } from "./fake-cloudflare-sites";
import { createSites } from "./fake-cloudflare-sites-data";

/**
 * Stands in for Cloudflare's sign-in and its API. Refusals are what the real
 * ones answered to a made-up client and token on 2026-12-24, or what the docs
 * say. Which scopes open which address follows the generated definitions in
 * github.com/cloudflare/mcp.
 */

const secret = (kind: string) => `${kind}-${randomBytes(12).toString("hex")}`;

interface Grant {
  scopes: string[];
  isEnded: boolean;
}

export class Refusal extends Error {
  readonly status: number;
  readonly code: number;
  constructor(status: number, code: number, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type Handler = (request: {
  parts: string[];
  query: URLSearchParams;
  body: Record<string, unknown>;
}) => unknown;

export interface Route {
  method: string;
  path: RegExp;
  /** Any one of these is enough. */
  scopes: string[];
  handle: Handler;
}

/** What a list returns: the wrapper pages it. */
export class List {
  readonly items: readonly unknown[];
  /** For a list that has its own way to say what's next. */
  readonly info: object | undefined;
  constructor(items: readonly unknown[], info?: object) {
    this.items = items;
    this.info = info;
  }
}

const ADDRESSES = ["A", "AAAA", "CNAME"];

/** This server's OAuth client. */
export const CLOUDFLARE_CLIENT = {
  clientId: "cloudflare-client",
  clientSecret: secret("client-secret"),
};

export function startFakeCloudflareApi() {
  const app = {
    ...CLOUDFLARE_CLIENT,
    grantTypes: ["authorization_code", "refresh_token"],
  };
  const codes = new Map<
    string,
    { grant: Grant; challenge: string; redirectUri: string }
  >();
  const access = new Map<string, Grant>();
  const refresh = new Map<string, Grant>();

  const createData = () => ({
    zones: createZones(),
    records: createRecords(),
    tunnels: createTunnels(),
    routes: createRoutes(),
    applications: createApplications(),
    policies: createPolicies(),
    serviceTokens: createServiceTokens(),
    /** What else is in a tunnel's settings, next to its routes. */
    tunnelSettings: new Map<string, object>(),
    ...createSites(),
  });
  const state = {
    ...createData(),
    /** Every request that could change something, as it was sent. */
    changes: [] as { method: string; path: string; body: unknown }[],
    /** Undefined leaves it out of the answer. */
    expiresIn: 3600 as number | undefined,
    /** Signs in, but the answer with the tokens gets lost. */
    losesTokens: false,
    /** What it says about a tunnel without any routes yet: nothing, or that there's no such thing. */
    refusesEmptyRoutes: false,
    isDown: false,
    /** An account that never set it up has no Access. The status is real. The code and the words may be others there. */
    hasZeroTrust: true,
    /** What the next change is refused with. */
    refusal: undefined as Refusal | undefined,
    /** Which change goes wrong, by its number from 1: refused, done while the answer gets lost, or only done once `finishLate` is called. */
    fault: undefined as
      | { change: number; kind: "refused" | "lost" | "late" }
      | undefined,
    finishLate: () => {},
    /** What was open to anyone for a moment, after any change. */
    everOpen: [] as string[],
    /** What a change waits for, after it arrived and before it's answered. */
    hold: undefined as Promise<void> | undefined,
    /** What the sign-in answers instead of tokens. */
    signInRefusal: undefined as { status: number; error: string } | undefined,
    /** How many times ending a sign-in fails. */
    failedEnds: 0,
  };

  // The sign-in.

  function give(grant: Grant) {
    const accessToken = secret("cf-access");
    access.set(accessToken, grant);
    const refreshToken = grant.scopes.includes("offline_access")
      ? secret("cf-refresh")
      : undefined;
    if (refreshToken) refresh.set(refreshToken, grant);
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: state.expiresIn,
      scope: grant.scopes.join(" "),
      token_type: "bearer",
    };
  }

  const isActive = (grant: Grant | undefined): grant is Grant =>
    grant !== undefined && !grant.isEnded;

  function exchange(form: Record<string, string>) {
    if (form.grant_type === "refresh_token") {
      if (!app.grantTypes.includes("refresh_token")) return undefined;
      const old = form.refresh_token ?? "";
      const grant = refresh.get(old);
      // Each works once. Using one again ends the whole sign-in.
      if (!grant || grant.isEnded || !refresh.delete(old)) return undefined;
      for (const [token, each] of access) {
        if (each === grant) access.delete(token);
      }
      return give(grant);
    }
    const code = codes.get(form.code ?? "");
    codes.delete(form.code ?? "");
    const challenge = createHash("sha256")
      .update(form.code_verifier ?? "")
      .digest("base64url");
    const isRight =
      code?.challenge === challenge && code.redirectUri === form.redirect_uri;
    return code && isRight ? give(code.grant) : undefined;
  }

  async function signIn(path: string, request: Request): Promise<Response> {
    const expected = Buffer.from(`${app.clientId}:${app.clientSecret}`);
    const authorization = request.headers.get("authorization");
    if (authorization !== `Basic ${expected.toString("base64")}`) {
      const error_description =
        "Client authentication failed (e.g., unknown client, no client authentication included, or unsupported authentication method).";
      return Response.json(
        { error: "invalid_client", error_description },
        { status: 401 },
      );
    }
    const form = Object.fromEntries(new URLSearchParams(await request.text()));
    if (state.signInRefusal) {
      const { error, status } = state.signInRefusal;
      return Response.json({ error }, { status });
    }
    if (path === "/oauth2/revoke") {
      if (state.failedEnds > 0) {
        state.failedEnds -= 1;
        return new Response("", { status: 503 });
      }
      const token = form.token ?? "";
      const grant = refresh.get(token) ?? access.get(token);
      if (grant) grant.isEnded = true;
      return new Response();
    }
    const tokens = exchange(form);
    if (tokens && state.losesTokens) return new Response("", { status: 502 });
    if (tokens) return Response.json(tokens);
    const isAllowed = app.grantTypes.includes(form.grant_type ?? "");
    return Response.json(
      { error: isAllowed ? "invalid_grant" : "unauthorized_client" },
      { status: 400 },
    );
  }

  // The API.

  function recordsOf(zoneId = ""): FakeRecord[] {
    const records = state.records[zoneId];
    if (records) return records;
    throw new Refusal(
      400,
      7003,
      `Could not route to /zones/${zoneId}, perhaps your object identifier is invalid?`,
    );
  }

  function recordIn(zoneId: string | undefined, id: string | undefined) {
    const record = recordsOf(zoneId).find((each) => each.id === id);
    if (record) return record;
    throw new Refusal(404, 81044, "Record does not exist.");
  }

  function checkRecord(record: FakeRecord, others: FakeRecord[]) {
    const same = others.filter(({ name }) => name === record.name);
    if (same.some((each) => each.content === record.content)) {
      throw new Refusal(400, 81058, "An identical record already exists.");
    }
    const addresses = same.filter(({ type }) => ADDRESSES.includes(type));
    const isCname = record.type === "CNAME";
    if (
      ADDRESSES.includes(record.type) &&
      addresses.some(({ type }) => isCname || type === "CNAME")
    ) {
      throw new Refusal(
        400,
        81053,
        "An A, AAAA, or CNAME record with that host already exists. For more details, refer to <https://developers.cloudflare.com/dns/manage-dns-records/troubleshooting/records-with-same-name/>.",
      );
    }
    if (record.proxied) record.ttl = 1;
  }

  const accountOnly =
    (handle: Handler): Handler =>
    (request) => {
      if (request.parts[0] === ACCOUNT.id) return handle(request);
      throw new Refusal(403, 10000, "Authentication error");
    };
  const tunnelOf = (id: string | undefined) => {
    const tunnel = state.tunnels.find((each) => each.id === id);
    if (tunnel) return tunnel;
    throw new Refusal(404, 1003, "Tunnel not found");
  };

  const setup = createSetup(state, accountOnly);
  const siteRoutes = createSiteRoutes(state, accountOnly);

  const V4 = "^/client/v4";
  const ACCOUNTS = `${V4}/accounts/([^/]+)`;
  const DNS = `${V4}/zones/([^/]+)/dns_records`;
  const ROUTES: Route[] = [
    {
      method: "GET",
      path: new RegExp(`${V4}/zones$`),
      scopes: ["zone.read"],
      handle: ({ query }) => {
        const name = query.get("name");
        return new List(
          state.zones.filter((zone) => !name || zone.name === name),
        );
      },
    },
    {
      method: "GET",
      path: new RegExp(`${DNS}$`),
      scopes: ["dns.read", "dns.write"],
      handle({ parts: [zone], query }) {
        const [name, type] = [query.get("name"), query.get("type")];
        return new List(
          recordsOf(zone).filter(
            (each) =>
              (!name || each.name === name) && (!type || each.type === type),
          ),
        );
      },
    },
    {
      method: "GET",
      path: new RegExp(`${DNS}/([^/]+)$`),
      scopes: ["dns.read", "dns.write"],
      handle: ({ parts: [zone, id] }) => recordIn(zone, id),
    },
    {
      method: "POST",
      path: new RegExp(`${DNS}$`),
      scopes: ["dns.write"],
      handle({ parts: [zone], body }) {
        const now = new Date().toISOString();
        const record = {
          proxied: false,
          proxiable: true,
          ttl: 1,
          comment: null,
          ...body,
          id: randomBytes(16).toString("hex"),
          created_on: now,
          modified_on: now,
        } as FakeRecord;
        const records = recordsOf(zone);
        checkRecord(record, records);
        records.push(record);
        return record;
      },
    },
    {
      method: "PATCH",
      path: new RegExp(`${DNS}/([^/]+)$`),
      scopes: ["dns.write"],
      handle({ parts: [zone, id], body }) {
        const record = recordIn(zone, id);
        const changed = {
          ...record,
          ...body,
          modified_on: new Date().toISOString(),
        };
        const others = recordsOf(zone).filter((each) => each !== record);
        checkRecord(changed, others);
        return Object.assign(record, changed);
      },
    },
    {
      method: "DELETE",
      path: new RegExp(`${DNS}/([^/]+)$`),
      scopes: ["dns.write"],
      handle({ parts: [zone, id] }) {
        const record = recordIn(zone, id);
        const records = recordsOf(zone);
        records.splice(records.indexOf(record), 1);
        return { id };
      },
    },
    {
      method: "GET",
      path: new RegExp(`${ACCOUNTS}/cfd_tunnel$`),
      scopes: ["argotunnel.read", "argotunnel.write"],
      handle: accountOnly(() => new List(state.tunnels)),
    },
    {
      method: "GET",
      path: new RegExp(`${ACCOUNTS}/cfd_tunnel/([^/]+)/configurations$`),
      scopes: ["argotunnel.read", "argotunnel.write"],
      handle: accountOnly(({ parts: [, id] }) => {
        const { config_src } = tunnelOf(id);
        const ingress = state.routes.get(id ?? "");
        if (!ingress && state.refusesEmptyRoutes) {
          throw new Refusal(404, 1055, "Configuration not found");
        }
        return {
          tunnel_id: id,
          source: config_src,
          config: ingress
            ? { ...state.tunnelSettings.get(id ?? ""), ingress }
            : null,
        };
      }),
    },
    {
      method: "GET",
      path: new RegExp(`${ACCOUNTS}/access/apps$`),
      scopes: ["access-app.read", "access-app.write"],
      handle: accountOnly(() => new List(state.applications)),
    },
    {
      method: "GET",
      path: new RegExp(`${ACCOUNTS}/access/apps/([^/]+)/policies$`),
      scopes: ["access-policy.read", "access-policy.write"],
      handle: accountOnly(({ parts: [, id] }) => {
        const found = state.applications.find((each) => each.id === id);
        if (found) return new List(found.policies);
        throw new Refusal(404, 11021, "access.api.error.not_found");
      }),
    },
    {
      method: "GET",
      path: new RegExp(`${ACCOUNTS}/access/policies$`),
      scopes: ["access-policy.read", "access-policy.write"],
      handle: accountOnly(() => new List(state.policies)),
    },
    {
      method: "GET",
      path: new RegExp(`${ACCOUNTS}/access/service_tokens$`),
      scopes: ["access-service-token.read", "access-service-token.write"],
      handle: accountOnly(() => new List(state.serviceTokens)),
    },
  ];

  function pageOf({ items, info }: List, query: URLSearchParams) {
    if (info) return { result: items, result_info: info };
    const page = Number(query.get("page") ?? 1);
    const perPage = Number(query.get("per_page") ?? 20);
    const result = items.slice((page - 1) * perPage, page * perPage);
    return {
      result,
      result_info: {
        page,
        per_page: perPage,
        count: result.length,
        total_count: items.length,
      },
    };
  }

  function answer(route: Route, request: Parameters<Handler>[0]) {
    const result = route.handle(request);
    const envelope = { success: true, errors: [], messages: [] };
    return result instanceof List
      ? { ...envelope, ...pageOf(result, request.query) }
      : { ...envelope, result };
  }

  async function callApi(url: URL, request: Request): Promise<Response> {
    const { method } = request;
    const token = request.headers.get("authorization")?.slice("Bearer ".length);
    const grant = access.get(token ?? "");
    if (!isActive(grant)) throw new Refusal(403, 9109, "Invalid access token");
    const isForm = request.headers
      .get("content-type")
      ?.startsWith("multipart/form-data");
    const text = isForm ? "" : await request.text();
    const body = isForm
      ? Object.fromEntries(await request.formData())
      : text
        ? JSON.parse(text)
        : {};
    const path = url.pathname;
    if (path === "/client/v4/graphql") {
      return Response.json(answerAnalytics(state, grant.scopes, body));
    }
    if (method !== "GET") {
      const { refusal } = state;
      state.refusal = undefined;
      if (refusal) throw refusal;
      state.changes.push({ method, path, body });
      await state.hold;
    }
    const fault =
      method !== "GET" && state.fault?.change === state.changes.length
        ? state.fault.kind
        : undefined;
    if (fault === "refused") throw new Refusal(400, 1000, "Made to fail");
    for (const route of [...ROUTES, ...setup.routes, ...siteRoutes]) {
      const parts = route.method === method && path.match(route.path)?.slice(1);
      if (!parts) continue;
      if (!route.scopes.some((scope) => grant.scopes.includes(scope))) {
        throw new Refusal(403, 10000, "Authentication error");
      }
      if (!state.hasZeroTrust && path.includes("/access/")) {
        throw new Refusal(403, 10000, "Authentication error");
      }
      const query = url.searchParams;
      const run = () => {
        const answered = answer(route, { parts, query, body });
        state.everOpen.push(...setup.unlocked());
        return answered;
      };
      if (fault === "late") {
        state.finishLate = run;
        return new Response("", { status: 504 });
      }
      const answered = run();
      if (fault === "lost") return new Response("", { status: 502 });
      return Response.json(answered);
    }
    throw new Refusal(400, 7000, "No route for that URI");
  }

  const server = Bun.serve({
    port: 0,
    async fetch(request, server) {
      const url = new URL(request.url);
      const [, start, first = "", ...rest] = url.pathname.split("/");
      if (start === "edge") {
        const path = `/${rest.join("/")}`;
        const visited = await setup.visit(first, path, request);
        // No status of the web's, so the caller can tell.
        return visited ?? new Response("", { status: 599 });
      }
      if (start === "connect") {
        // A connected tunnel stays open even while the test is doing other work.
        server.timeout(request, 0);
        return holdTunnel(await request.text());
      }
      if (state.isDown) return new Response("", { status: 503 });
      if (url.pathname.startsWith("/oauth2/")) {
        return signIn(url.pathname, request);
      }
      try {
        return await callApi(url, request);
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        const { code, message, status } = error;
        const errors = [{ code, message }];
        return Response.json(
          { success: false, errors, messages: [], result: null },
          { status },
        );
      }
    },
  });

  /** Open for as long as the fake cloudflared holds on. */
  function holdTunnel(token: string): Response {
    let cutOff = () => {};
    const close = setup.connect(token, () => cutOff());
    if (!close) return new Response("Unauthorized", { status: 401 });
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue("connected\n");
        cutOff = () => controller.close();
      },
      cancel: close,
    });
    return new Response(body);
  }

  const isEnded = (token: string) => !isActive(access.get(token));

  return {
    ...{ app, state, isEnded, setup, url: server.url.origin },
    /** Forgets what tests changed, and every sign-in. */
    reset() {
      Object.assign(state, createData(), {
        changes: [],
        expiresIn: 3600,
        losesTokens: false,
        refusesEmptyRoutes: false,
        isDown: false,
        hasZeroTrust: true,
        refusal: undefined,
        fault: undefined,
        finishLate: () => {},
        everOpen: [],
        hold: undefined,
        signInRefusal: undefined,
        failedEnds: 0,
      });
      app.grantTypes = ["authorization_code", "refresh_token"];
      setup.reset();
      access.clear();
      refresh.clear();
    },
    /** Brings back what's in the account. Sign-ins stay. */
    restore: () => void Object.assign(state, createData()),
    /** Sign-ins that nobody ended. */
    activeGrants: () =>
      [...new Set([...access.values(), ...refresh.values()])].filter(isActive),
    /** A token without going through the sign-in. */
    createToken: (scopes: string[]) =>
      give({ scopes, isEnded: false }).access_token,
    /** The user says yes on Cloudflare's page, but may leave out some permissions. Returns the way back. */
    approve(page: URL, { without = [] }: { without?: string[] } = {}): URL {
      const { searchParams } = page;
      const scopes = searchParams.get("scope")?.split(" ") ?? [];
      const code = secret("code");
      const redirectUri = searchParams.get("redirect_uri") ?? "";
      codes.set(code, {
        grant: {
          scopes: scopes.filter((scope) => !without.includes(scope)),
          isEnded: false,
        },
        challenge: searchParams.get("code_challenge") ?? "",
        redirectUri,
      });
      const back = new URL(redirectUri);
      back.searchParams.set("code", code);
      back.searchParams.set("state", searchParams.get("state") ?? "");
      return back;
    },
    stop: () => server.stop(true),
  };
}

export type FakeCloudflareApi = ReturnType<typeof startFakeCloudflareApi>;
