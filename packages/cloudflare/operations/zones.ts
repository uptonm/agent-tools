import { refuse } from "@agent-tools/internal";
import { z } from "zod";
import { type CloudflareClient, takeItems } from "../client";
import { isAtOrUnder, plainName } from "./names";
import { pickOne } from "./pick-one";

const zoneSchema = z.object({
  id: z.string(),
  name: z.string().toLowerCase(),
  status: z.string().nullish(),
  paused: z.boolean().nullish(),
  type: z.string().nullish(),
  name_servers: z.array(z.string()).nullish(),
  created_on: z.string().nullish(),
  account: z.object({ id: z.string(), name: z.string() }),
});
export type Zone = z.output<typeof zoneSchema>;

export const eachZone = (client: CloudflareClient, name?: string) =>
  client.each("/zones", { name }, zoneSchema);

const summarize = ({ id, name, status, account }: Zone) => ({
  id,
  name,
  status: status ?? null,
  account: account.name,
});

export async function listZones(client: CloudflareClient, limit: number) {
  const { items, hasMore } = await takeItems(eachZone(client), limit);
  return { zones: items.map(summarize), hasMore };
}

/** By ID or exact name. */
export async function findZone(
  client: CloudflareClient,
  ref: string,
): Promise<Zone> {
  const isId = /^[0-9a-f]{32}$/i.test(ref);
  // A name is looked up by Cloudflare. For an ID, the list says what the sign-in may see.
  const name = isId ? undefined : plainName(ref);
  const zones = await Array.fromAsync(eachZone(client, name));
  return pickOne("zone", name ?? ref, zones);
}

/** The one that a host name belongs to. The host may start with a star. */
export async function zoneAround(
  client: CloudflareClient,
  host: string,
): Promise<Zone> {
  const zones = await Array.fromAsync(eachZone(client));
  const [zone] = zones
    .filter(({ name }) => isAtOrUnder(host, name))
    .sort((a, b) => b.name.length - a.name.length);
  if (zone) return zone;
  const names = zones.map(({ name }) => name).join(", ") || "none";
  throw refuse(
    `${host} isn't in a zone that this sign-in reaches. Those are: ${names}.`,
  );
}

export async function getZone(client: CloudflareClient, ref: string) {
  const zone = await findZone(client, ref);
  return {
    ...summarize(zone),
    type: zone.type ?? null,
    isPaused: zone.paused ?? false,
    nameServers: zone.name_servers ?? [],
    createdAt: zone.created_on ?? null,
  };
}
