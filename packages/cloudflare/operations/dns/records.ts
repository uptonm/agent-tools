import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { type CloudflareClient, takeItems } from "../../client";
import { plainName } from "../names";
import { findZone, type Zone } from "../zones";

/** What Cloudflare gives as a TTL that it picks itself. */
export const AUTOMATIC = 1;

const recordSchema = z.object({
  id: z.string(),
  type: z.string(),
  name: z.string().transform(plainName),
  content: z.string().default(""),
  proxied: z.boolean().default(false),
  ttl: z.number().default(AUTOMATIC),
  priority: z.number().nullish(),
  comment: z.string().nullish(),
  created_on: z.string().nullish(),
  modified_on: z.string().nullish(),
});
export type DnsRecord = z.output<typeof recordSchema>;

/** What a user decides about a record. */
export type RecordValues = Pick<
  DnsRecord,
  "type" | "name" | "content" | "proxied" | "ttl" | "priority" | "comment"
>;

export const showRecord = (record: DnsRecord) => ({
  id: record.id,
  type: record.type,
  name: record.name,
  content: record.content,
  proxied: record.proxied,
  ttl: record.ttl === AUTOMATIC ? "automatic" : record.ttl,
  priority: record.priority ?? null,
  comment: record.comment ?? null,
  createdAt: record.created_on ?? null,
  modifiedAt: record.modified_on ?? null,
});

/** Only the ID is needed to find a zone's records. */
type ZoneRef = Pick<Zone, "id">;

const pathOf = (zone: ZoneRef, id?: string) =>
  `/zones/${pathPart(zone.id)}/dns_records${id === undefined ? "" : `/${pathPart(id)}`}`;

const eachRecord = (
  client: CloudflareClient,
  zone: ZoneRef,
  filter: { name?: string; type?: string } = {},
  perPage?: number,
) => client.each(pathOf(zone), filter, recordSchema, perPage);

/** All of a zone's records, for looking at them as a whole. */
export const readAllRecords = (client: CloudflareClient, zone: ZoneRef) =>
  Array.fromAsync(eachRecord(client, zone, {}, 1_000));

/** Reads each zone's records only once, however often they're asked for. */
export function recordReader(client: CloudflareClient) {
  const read = new Map<string, Promise<readonly DnsRecord[]>>();
  return (zone: ZoneRef) => {
    const records = read.get(zone.id) ?? readAllRecords(client, zone);
    read.set(zone.id, records);
    return records;
  };
}

export async function listRecords(
  client: CloudflareClient,
  zoneRef: string,
  { limit, ...filter }: { name?: string; type?: string; limit: number },
) {
  const zone = await findZone(client, zoneRef);
  const records = eachRecord(client, zone, filter);
  const { items, hasMore } = await takeItems(records, limit);
  return { zone: zone.name, records: items.map(showRecord), hasMore };
}

export async function getRecord(
  client: CloudflareClient,
  zoneRef: string,
  id: string,
) {
  const zone = await findZone(client, zoneRef);
  const record = await client.get(pathOf(zone, id), recordSchema);
  return { zone: zone.name, record: showRecord(record) };
}

export const createRecord = (
  client: CloudflareClient,
  zone: ZoneRef,
  values: RecordValues,
) => client.change("POST", pathOf(zone), values, recordSchema);

/** Sends only what changes, so everything else stays as it is. */
export const updateRecord = (
  client: CloudflareClient,
  zone: ZoneRef,
  id: string,
  changes: Partial<RecordValues>,
) => client.change("PATCH", pathOf(zone, id), changes, recordSchema);

export async function deleteRecord(
  client: CloudflareClient,
  zone: ZoneRef,
  id: string,
): Promise<void> {
  const deleted = await client.change(
    "DELETE",
    pathOf(zone, id),
    undefined,
    z.object({ id: z.string() }),
  );
  if (deleted.id !== id) {
    throw new ToolError("upstream", "Cloudflare deleted another record.");
  }
}
