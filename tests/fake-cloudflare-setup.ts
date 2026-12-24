import { randomBytes, randomUUID } from "node:crypto";
import type {
  FakeApplication,
  FakeRecord,
  Ingress,
} from "./fake-cloudflare-data";
import { type Handler, Refusal, type Route } from "./fake-cloudflare-server";

/** What setting up the home box asks of Cloudflare, and the address it then has. */

interface State {
  records: Record<string, FakeRecord[]>;
  tunnels: { id: string; name: string; status: string }[];
  routes: Map<string, Ingress[]>;
  tunnelSettings: Map<string, object>;
  applications: FakeApplication[];
  serviceTokens: { id: string; client_id: string }[];
}

const V4 = "^/client/v4/accounts/([^/]+)";

export function createSetup(
  state: State,
  accountOnly: (handle: Handler) => Handler,
) {
  /** By the service token's client ID. Cloudflare shows each once. */
  const clientSecrets = new Map<string, string>();
  const tunnelTokens = new Map<string, string>();
  const deletedTunnels: object[] = [];
  /** Tunnels that a cloudflared has open, with what cuts it off. */
  const open = new Map<string, () => void>();

  function take<Item extends { id: string }>(
    items: Item[],
    id: string | undefined,
  ) {
    const index = items.findIndex((each) => each.id === id);
    const [item] = index < 0 ? [] : items.splice(index, 1);
    if (!item) throw new Refusal(404, 1003, "Not found");
    return { id: item.id };
  }
  function oneOf<Item extends { id: string }>(
    items: Item[],
    id: string | undefined,
  ) {
    const item = items.find((each) => each.id === id);
    if (item) return item;
    throw new Refusal(404, 1003, "Not found");
  }
  const made = () => ({
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  const tunnelOf = (id: string | undefined) => {
    const tunnel = state.tunnels.find((each) => each.id === id);
    if (tunnel) return tunnel;
    throw new Refusal(404, 1003, "Tunnel not found");
  };

  const route = (
    method: string,
    path: string,
    scopes: string[],
    handle: Handler,
  ): Route => ({
    method,
    path: new RegExp(`${V4}/${path}$`),
    scopes,
    handle: accountOnly(handle),
  });
  const routes: Route[] = [
    route(
      "POST",
      "access/service_tokens",
      ["access-service-token.write"],
      ({ body }) => {
        const token = {
          id: randomUUID(),
          name: String(body.name),
          client_id: `${randomBytes(16).toString("hex")}.access`,
          duration: String(body.duration),
          expires_at: "2027-12-24T01:02:03Z",
          enabled: true,
          ...made(),
        };
        const secret = `service-secret-${randomBytes(16).toString("hex")}`;
        clientSecrets.set(token.client_id, secret);
        state.serviceTokens.push(token);
        return { ...token, client_secret: secret };
      },
    ),
    route(
      "GET",
      "access/service_tokens/([^/]+)",
      ["access-service-token.read", "access-service-token.write"],
      ({ parts: [, id] }) => oneOf(state.serviceTokens, id),
    ),
    route(
      "GET",
      "access/apps/([^/]+)",
      ["access-app.read", "access-app.write"],
      ({ parts: [, id] }) => oneOf(state.applications, id),
    ),
    route(
      "DELETE",
      "access/service_tokens/([^/]+)",
      ["access-service-token.write"],
      ({ parts: [, id] }) => take(state.serviceTokens, id),
    ),
    route("POST", "access/apps", ["access-app.write"], ({ body }) => {
      const { domain, policies = [], ...rest } = body;
      if (state.applications.some((each) => each.domain === domain)) {
        throw new Refusal(409, 11010, "access.api.error.application_exists");
      }
      const application = {
        ...rest,
        id: randomUUID(),
        name: String(body.name),
        type: String(body.type),
        domain: String(domain),
        destinations: [{ type: "public", uri: domain }],
        policies: (policies as object[]).map((policy) => ({
          id: randomUUID(),
          ...policy,
        })),
        ...made(),
      };
      state.applications.push(application);
      return application;
    }),
    route(
      "DELETE",
      "access/apps/([^/]+)",
      ["access-app.write"],
      ({ parts: [, id] }) => take(state.applications, id),
    ),
    route("POST", "cfd_tunnel", ["argotunnel.write"], ({ body }) => {
      const name = String(body.name);
      if (state.tunnels.some((each) => each.name === name)) {
        throw new Refusal(
          409,
          1013,
          "You already have a tunnel with this name",
        );
      }
      const tunnel = {
        id: randomUUID(),
        name,
        status: "inactive",
        config_src: body.config_src,
        connections: [],
        ...made(),
      };
      tunnelTokens.set(
        tunnel.id,
        `tunnel-token-${randomBytes(24).toString("hex")}`,
      );
      state.tunnels.push(tunnel);
      return tunnel;
    }),
    route(
      "PUT",
      "cfd_tunnel/([^/]+)/configurations",
      ["argotunnel.write"],
      ({ parts: [, id], body }) => {
        const { ingress } = body.config as { ingress: Ingress[] };
        if (ingress.at(-1)?.hostname) {
          throw new Refusal(400, 1056, "The last rule must match all URLs");
        }
        state.routes.set(tunnelOf(id).id, ingress);
        const { ingress: _routes, ...others } = Object(body.config);
        state.tunnelSettings.set(tunnelOf(id).id, others);
        return { tunnel_id: id, config: body.config };
      },
    ),
    route(
      "GET",
      "cfd_tunnel/([^/]+)",
      ["argotunnel.read", "argotunnel.write"],
      ({ parts: [, id] }) =>
        deletedTunnels.find((each) => "id" in each && each.id === id) ??
        tunnelOf(id),
    ),
    // Only for those who may change tunnels, because it opens one.
    route(
      "GET",
      "cfd_tunnel/([^/]+)/token",
      ["argotunnel.write"],
      ({ parts: [, id] }) => tunnelTokens.get(tunnelOf(id).id),
    ),
    route(
      "DELETE",
      "cfd_tunnel/([^/]+)/connections",
      ["argotunnel.write"],
      ({ parts: [, id] }) => {
        open.get(tunnelOf(id).id)?.();
        return null;
      },
    ),
    route(
      "DELETE",
      "cfd_tunnel/([^/]+)",
      ["argotunnel.write"],
      ({ parts: [, id] }) => {
        if (id && open.has(id)) {
          throw new Refusal(
            400,
            1022,
            "Cannot delete tunnel because it has active connections",
          );
        }
        const tunnel = tunnelOf(id);
        deletedTunnels.push({ ...tunnel, deleted_at: "2026-12-24T01:02:03Z" });
        return take(state.tunnels, id);
      },
    ),
  ];

  const recordAt = (hostname: string) =>
    Object.values(state.records)
      .flat()
      .find(({ name }) => name === hostname);
  const lockOf = (hostname: string) =>
    state.applications.find(({ domain }) => domain === hostname);

  /** Whether this service token gets through the application. */
  function letsIn(lock: FakeApplication, headers: Headers): boolean {
    const id = headers.get("cf-access-client-id") ?? "";
    const secret = headers.get("cf-access-client-secret");
    if (!secret || clientSecrets.get(id) !== secret) return false;
    const token = state.serviceTokens.find((each) => each.client_id === id);
    const policies = JSON.stringify(lock.policies);
    return token !== undefined && policies.includes(`"${token.id}"`);
  }

  const edge = {
    /** How many requests find the lock not there yet: Access takes a moment. */
    lockDelay: 0,
    /** Where `serve` listens, whatever the route says. */
    servePort: 0,
    /** The tunnels' routes that were used. */
    used: [] as string[],
  };

  /** What someone gets who opens an address. Undefined when it doesn't resolve. */
  async function visit(
    hostname: string,
    path: string,
    request: Request,
  ): Promise<Response | undefined> {
    const record = recordAt(hostname);
    if (!record) return undefined;
    const isLocked = edge.lockDelay === 0;
    if (!isLocked) edge.lockDelay -= 1;
    const lock = isLocked ? lockOf(hostname) : undefined;
    if (lock && !letsIn(lock, request.headers)) {
      return Response.redirect("https://team.cloudflareaccess.com/login");
    }
    const id = record.content.replace(/\.cfargotunnel\.com$/, "");
    if (!open.has(id)) return new Response("error code: 1033", { status: 530 });
    const found = state.routes
      .get(id)
      ?.find((each) => !each.hostname || each.hostname === hostname);
    if (!found?.hostname) return new Response("", { status: 404 });
    edge.used.push(found.service);
    const url = `http://127.0.0.1:${edge.servePort}${path}`;
    const body = await request.text();
    return fetch(url, { method: request.method, body }).catch(
      () => new Response("Bad gateway", { status: 502 }),
    );
  }

  return {
    routes,
    edge,
    visit,
    /** Addresses that lead to a tunnel with nothing in front, right now. */
    unlocked: () =>
      Object.values(state.records)
        .flat()
        .filter(({ content }) =>
          state.tunnels.some(({ id }) => content === `${id}.cfargotunnel.com`),
        )
        .map(({ name }) => name)
        .filter((name) => !lockOf(name)?.policies.length),
    /** As cloudflared does with a token. `cutOff` is called when Cloudflare ends it. Returns the way to close it, or undefined for a wrong one. */
    connect(token: string, cutOff = () => {}) {
      const [id] =
        [...tunnelTokens].find(([, each]) => each === token.trim()) ?? [];
      if (!id || !state.tunnels.some((each) => each.id === id))
        return undefined;
      const close = () => void open.delete(id);
      open.set(id, () => {
        close();
        cutOff();
      });
      return close;
    },
    secrets: () => [...clientSecrets.values(), ...tunnelTokens.values()],
    reset() {
      Object.assign(edge, { lockDelay: 0, used: [] });
      deletedTunnels.length = 0;
      for (const each of [clientSecrets, tunnelTokens, open]) each.clear();
    },
  };
}
