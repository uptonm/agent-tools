import { HOME_BOX_PORT, pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareClient } from "../client";
import { AUTOMATIC, createRecord } from "../operations/dns/records";
import { type Keys, nameOf, type Setup } from "./names";

/** A year. The Home Connection page shows the day it ends. */
const TOKEN_LASTS = "8760h";

const idSchema = z.object({ id: z.string().min(1) });
const serviceTokenSchema = idSchema.extend({
  client_id: z.string().min(1),
  client_secret: z.string().min(1),
  expires_at: z.string().nullish(),
});
const applicationSchema = idSchema.extend({
  domain: z.string(),
  policies: z.array(z.object({ decision: z.string() })),
});

/** Where the tunnel leads: `agent-tools serve`, on the box itself. */
export const SERVE = `http://127.0.0.1:${HOME_BOX_PORT}`;
/** What a tunnel answers for an address that it has no route for. */
export const NOWHERE = "http_status:404";

export const tunnelHost = (tunnelId: string) => `${tunnelId}.cfargotunnel.com`;

/** Keeps what was just learned, before anything else is made. */
export type Note = (learned: {
  ids?: Setup["ids"];
  keys?: Partial<Keys>;
}) => Promise<void>;

/**
 * Makes the service token, the application that lets in nothing else, the
 * tunnel, and last the record that makes the address resolve. So the lock is
 * there before the address is, wherever this stops.
 *
 * The tunnel leads to nothing until the box opens it, and that takes its token.
 * Whoever calls this must hold the token back until the lock was seen to work.
 *
 * Undoes nothing itself: on any failure, `remove` does.
 */
export async function build(
  client: CloudflareClient,
  { tag, hostname, accountId, zoneId }: Setup,
  note: Note,
): Promise<void> {
  const account = `/accounts/${pathPart(accountId)}`;
  const name = nameOf(tag);

  const token = await client.change(
    "POST",
    `${account}/access/service_tokens`,
    { name, duration: TOKEN_LASTS },
    serviceTokenSchema,
  );
  await note({
    ids: { token: token.id },
    keys: {
      accessId: token.client_id,
      accessSecret: token.client_secret,
      accessExpiresOn: token.expires_at?.slice(0, 10) ?? null,
    },
  });

  const application = await client.change(
    "POST",
    `${account}/access/apps`,
    {
      name,
      type: "self_hosted",
      domain: hostname,
      app_launcher_visible: false,
      policies: [
        {
          name,
          // Service Auth. With `allow`, it would ask for a login instead.
          decision: "non_identity",
          include: [{ service_token: { token_id: token.id } }],
        },
      ],
    },
    applicationSchema,
  );
  await note({ ids: { application: application.id } });
  const [policy, ...others] = application.policies;
  if (
    application.domain !== hostname ||
    policy?.decision !== "non_identity" ||
    others.length > 0
  ) {
    throw new ToolError(
      "upstream",
      "Cloudflare made another lock than the one asked for.",
    );
  }

  const tunnel = await client.change(
    "POST",
    `${account}/cfd_tunnel`,
    { name, config_src: "cloudflare" },
    idSchema,
  );
  await note({ ids: { tunnel: tunnel.id } });
  const tunnelPath = `${account}/cfd_tunnel/${pathPart(tunnel.id)}`;
  await client.change(
    "PUT",
    `${tunnelPath}/configurations`,
    {
      config: {
        ingress: [
          { hostname, service: SERVE },
          // Cloudflare wants one that takes the rest.
          { service: NOWHERE },
        ],
      },
    },
    z.unknown(),
  );
  const tunnelToken = await client.get(
    `${tunnelPath}/token`,
    z.string().min(1),
  );
  await note({ keys: { tunnelToken } });

  const record = await createRecord(
    client,
    { id: zoneId },
    {
      type: "CNAME",
      name: hostname,
      content: tunnelHost(tunnel.id),
      proxied: true,
      ttl: AUTOMATIC,
      comment: name,
    },
  );
  await note({ ids: { record: record.id } });
}
