import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import { type CloudflareClient, takeItems } from "../client";
import type { Account } from "./accounts";
import { pickOne } from "./pick-one";

const tunnelSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** inactive, degraded, healthy or down. */
  status: z.string().nullish(),
  /** Where its routes are set: `cloudflare`, or `local` for a file next to cloudflared. */
  config_src: z.string().nullish(),
  created_at: z.string().nullish(),
  conns_active_at: z.string().nullish(),
  conns_inactive_at: z.string().nullish(),
  connections: z
    .array(
      z.object({
        colo_name: z.string().nullish(),
        client_version: z.string().nullish(),
        opened_at: z.string().nullish(),
      }),
    )
    .nullish(),
});
type Tunnel = z.output<typeof tunnelSchema>;

const configurationSchema = z
  .object({
    config: z
      .object({
        ingress: z
          .array(
            z.object({
              hostname: z.string().nullish(),
              path: z.string().nullish(),
              service: z.string(),
            }),
          )
          .nullish(),
      })
      .nullish(),
  })
  .nullish();

export const tunnelsPath = (account: Account) =>
  `/accounts/${pathPart(account.id)}/cfd_tunnel`;

const eachTunnel = (client: CloudflareClient, account: Account) =>
  client.each(tunnelsPath(account), { is_deleted: "false" }, tunnelSchema);

export async function findTunnel(
  client: CloudflareClient,
  account: Account,
  ref: string,
): Promise<Tunnel> {
  const tunnels = await Array.fromAsync(eachTunnel(client, account));
  return pickOne("tunnel", ref, tunnels);
}

const summarize = (tunnel: Tunnel) => ({
  id: tunnel.id,
  name: tunnel.name,
  status: tunnel.status ?? null,
  connectedSince: tunnel.conns_active_at ?? null,
  disconnectedSince: tunnel.conns_inactive_at ?? null,
});

export async function listTunnels(
  client: CloudflareClient,
  account: Account,
  limit: number,
) {
  const { items, hasMore } = await takeItems(
    eachTunnel(client, account),
    limit,
  );
  return { tunnels: items.map(summarize), hasMore };
}

/** Null when they are in a file next to cloudflared, which Cloudflare doesn't have. */
async function readRoutes(
  client: CloudflareClient,
  account: Account,
  { id, config_src }: Tunnel,
) {
  if (config_src === "local") return null;
  const saved = await client.get(
    `${tunnelsPath(account)}/${pathPart(id)}/configurations`,
    configurationSchema,
  );
  // A route without a host name takes whatever the others don't.
  return (saved?.config?.ingress ?? []).map(({ hostname, path, service }) => ({
    hostname: hostname || null,
    path: path || null,
    service,
  }));
}

export async function getTunnel(
  client: CloudflareClient,
  account: Account,
  ref: string,
) {
  const tunnel = await findTunnel(client, account, ref);
  const connections = tunnel.connections ?? [];
  return {
    ...summarize(tunnel),
    createdAt: tunnel.created_at ?? null,
    routesSetOn: tunnel.config_src ?? null,
    routes: await readRoutes(client, account, tunnel),
    connections: connections.map((each) => ({
      location: each.colo_name ?? null,
      cloudflaredVersion: each.client_version ?? null,
      openedAt: each.opened_at ?? null,
    })),
  };
}
