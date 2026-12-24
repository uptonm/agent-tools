import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareClient } from "../client";
import { answersFor } from "../operations/dns/answers";
import { findClash } from "../operations/dns/clash";
import { AUTOMATIC, readAllRecords } from "../operations/dns/records";
import { eachZone } from "../operations/zones";
import type { Setup } from "./names";
import { routesOf } from "./routes";

const refuse = (message: string) => new ToolError("invalid_input", message);

/** The address when the owner leaves it to the setup: this, in a domain of theirs. */
export const USUAL_NAME = "home-connection";

/**
 * The usual address, in the zone that `near` is in, or else in the only zone
 * that this sign-in reaches. It doesn't guess between several. Whether the
 * address is free is for `findPlace`.
 */
export async function pickHostname(
  client: CloudflareClient,
  near: string | undefined,
): Promise<string> {
  const zones = await Array.fromAsync(eachZone(client));
  const names = [...new Set(zones.map(({ name }) => name))];
  const [nearest] = names
    .filter((name) => near === name || near?.endsWith(`.${name}`))
    .sort((a, b) => b.length - a.length);
  const [only, ...others] = names;
  const zone = nearest ?? (others.length === 0 ? only : undefined);
  if (zone) return `${USUAL_NAME}.${zone}`;
  throw refuse(
    only
      ? `You have more than one domain on Cloudflare: ${names.join(", ")}. Enter an address in the one you want, such as ${USUAL_NAME}.${only}.`
      : "This sign-in reaches no domain on Cloudflare. Home Connection needs one.",
  );
}

const applicationSchema = z.object({
  domain: z.string().nullish(),
  destinations: z.array(z.object({ uri: z.string().nullish() })).nullish(),
});

const tunnelSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullish(),
  /** `local` for one whose routes are in a file next to its cloudflared. Cloudflare doesn't know those. */
  config_src: z.string().nullish(),
});

/** The tunnel that has a route for this very host, also when no DNS record leads to it. */
async function findTunnelFor(
  client: CloudflareClient,
  accountId: string,
  hostname: string,
) {
  const all = client.each(
    `/accounts/${pathPart(accountId)}/cfd_tunnel`,
    { is_deleted: "false" },
    tunnelSchema,
  );
  for await (const tunnel of all) {
    if (tunnel.config_src === "local") continue;
    const routes = await routesOf(client, accountId, tunnel.id);
    if (routes.some((each) => each.hostname?.toLowerCase() === hostname)) {
      return tunnel;
    }
  }
  return undefined;
}

/** Whether an application covers this very host. One for a wildcard may stay: the more exact one wins. */
const isFor =
  (hostname: string) =>
  ({ domain, destinations }: z.output<typeof applicationSchema>) =>
    [domain, ...(destinations ?? []).map(({ uri }) => uri)].some(
      (each) => each?.toLowerCase().split("/")[0] === hostname,
    );

/** The zone and account for an address that nothing uses yet. Refuses any other address, before anything is made. */
export async function findPlace(
  client: CloudflareClient,
  hostname: string,
): Promise<Pick<Setup, "hostname" | "accountId" | "zoneId">> {
  const zones = await Array.fromAsync(eachZone(client));
  // Cloudflare's free certificates cover one level, so the zone is the name without its first part.
  const parent = hostname.slice(hostname.indexOf(".") + 1);
  const [zone, ...others] = zones.filter(({ name }) => name === parent);
  if (!zone || zones.some(({ name }) => name === hostname)) {
    const names = zones.map(({ name }) => name).join(", ") || "none";
    throw refuse(
      `${hostname} isn't directly under a zone that this sign-in reaches. Those are: ${names}.`,
    );
  }
  if (others.length > 0) {
    throw refuse(
      `More than one zone is called ${parent}. Sign in to only the account you mean.`,
    );
  }
  if (zone.status !== "active" || zone.paused) {
    throw refuse(`The zone ${zone.name} isn't active on Cloudflare yet.`);
  }

  const records = await readAllRecords(client, zone);
  const planned = {
    type: "CNAME",
    name: hostname,
    content: "",
    proxied: true,
    ttl: AUTOMATIC,
  };
  if (
    answersFor(hostname, records, zone).length > 0 ||
    findClash(planned, records, zone)
  ) {
    throw refuse(
      `${hostname} already leads somewhere. Pick an address that has no DNS record and no wildcard over it.`,
    );
  }
  const applications = client.each(
    `/accounts/${pathPart(zone.account.id)}/access/apps`,
    {},
    applicationSchema,
  );
  if ((await Array.fromAsync(applications)).some(isFor(hostname))) {
    throw refuse(
      `There's already an Access application for ${hostname}. Pick another address.`,
    );
  }
  const tunnel = await findTunnelFor(client, zone.account.id, hostname);
  if (tunnel) {
    throw refuse(
      `The tunnel ${tunnel.name ?? tunnel.id} already has a route for ${hostname}. Pick another address.`,
    );
  }
  return { hostname, accountId: zone.account.id, zoneId: zone.id };
}
