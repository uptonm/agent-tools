import { ToolError } from "@agent-tools/internal";
import type { CloudflareContext } from "../../connect";
import { isAtOrUnder, plainName } from "../names";
import { eachZone, findZone, type Zone } from "../zones";
import { type RecordsOf, traceHost } from "./answers";
import { findClash } from "./clash";
import { compareRecords, describeRecord, describeTakeover } from "./describe";
import {
  AUTOMATIC,
  createRecord,
  type DnsRecord,
  deleteRecord,
  type RecordValues,
  readAllRecords,
  showRecord,
  updateRecord,
} from "./records";

/**
 * Changing records. Every change is planned first, against the records as they
 * are, and planning refuses what would hurt. The refusal without `confirm`
 * describes that same plan, and confirming makes it again before anything is sent.
 */

/** The types whose value is one text. The others have parts of their own, so they're left to the dashboard. */
export const EDITABLE = ["A", "AAAA", "CNAME", "TXT", "MX"] as const;
const PROXIABLE = ["A", "AAAA", "CNAME"];

export interface NewRecord {
  zone: string;
  type: (typeof EDITABLE)[number];
  name: string;
  content: string;
  proxied?: boolean;
  ttl?: number;
  priority?: number;
  comment?: string;
}

export type RecordChanges = Partial<Omit<NewRecord, "zone" | "type">>;

interface Plan {
  /** What would change, for whoever has to confirm it. */
  description: string;
  apply(): Promise<object>;
}

const refuse = (message: string, preview?: string) =>
  new ToolError("invalid_input", message, { preview });

/** What Cloudflare would make of these values, or a refusal. */
function settle(values: RecordValues, zone: Zone): RecordValues {
  const name = plainName(values.name);
  if (!isAtOrUnder(name, zone.name)) {
    throw refuse(
      `${name} isn't in the zone ${zone.name}. Give the full name, such as www.${zone.name}.`,
    );
  }
  const { type, proxied, ttl, priority } = values;
  if (proxied && !PROXIABLE.includes(type)) {
    throw refuse(`Cloudflare can't proxy a record of type ${type}.`);
  }
  if (proxied && ttl !== AUTOMATIC) {
    throw refuse(
      "The TTL of a proxied record is always automatic: leave it out.",
    );
  }
  if ((type === "MX") !== (priority != null)) {
    throw refuse(
      type === "MX"
        ? "An MX record needs a priority."
        : `A record of type ${type} has no priority.`,
    );
  }
  const content =
    type === "CNAME" || type === "MX"
      ? plainName(values.content)
      : values.content.trim();
  return { ...values, name, content };
}

/** Refuses a change that would alter where one of our own hosts leads, however indirectly. */
async function guardOwnHosts(
  { client, ownHosts }: CloudflareContext,
  zone: Zone,
  records: readonly DnsRecord[],
  changed: readonly DnsRecord[],
): Promise<void> {
  const hosts = await ownHosts();
  const zones = await Array.fromAsync(eachZone(client));
  const read = new Map([[zone.id, Promise.resolve(records)]]);
  const now: RecordsOf = (each) => {
    const known = read.get(each.id) ?? readAllRecords(client, each);
    read.set(each.id, known);
    return known;
  };
  const then: RecordsOf = async (each) =>
    each.id === zone.id ? changed : now(each);

  for (const host of hosts) {
    const [before, after] = [
      await traceHost(host, zones, now),
      await traceHost(host, zones, then),
    ];
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      throw refuse(
        `Agent Tools itself needs ${host}, and this would change a record it depends on. If you mean to, do it in Cloudflare's dashboard.`,
      );
    }
  }
}

/** Refuses a record that can't be next to the others. */
function guardClash(
  values: RecordValues,
  others: readonly DnsRecord[],
  zone: Zone,
): void {
  const clash = findClash(values, others, zone);
  if (!clash) return;
  throw refuse(
    `This would clash with another record: ${clash.why}.`,
    `The other record, ${clash.with.id}: ${describeRecord(clash.with)}`,
  );
}

const lines = (...parts: (string | undefined)[]) =>
  parts.filter((part) => part !== undefined).join("\n");

export async function planCreation(
  context: CloudflareContext,
  { zone: zoneRef, ...asked }: NewRecord,
): Promise<Plan> {
  const { client } = context;
  const zone = await findZone(client, zoneRef);
  const values = settle({ proxied: false, ttl: AUTOMATIC, ...asked }, zone);
  const records = await readAllRecords(client, zone);
  await guardOwnHosts(context, zone, records, [
    ...records,
    { id: "new", ...values },
  ]);
  guardClash(values, records, zone);
  return {
    description: lines(
      `Would create: ${describeRecord(values)}`,
      describeTakeover(values.name, records, zone),
    ),
    apply: async () => ({
      zone: zone.name,
      created: showRecord(await createRecord(client, zone, values)),
    }),
  };
}

/** The zone, its records, and the one with exactly this ID. */
async function findRecord(
  { client }: CloudflareContext,
  zoneRef: string,
  id: string,
) {
  const zone = await findZone(client, zoneRef);
  const records = await readAllRecords(client, zone);
  const record = records.find((each) => each.id === id);
  if (record) return { zone, records, record };
  throw new ToolError(
    "not_found",
    `The zone ${zone.name} has no DNS record with the ID ${id}.`,
  );
}

export async function planUpdate(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
  asked: RecordChanges,
): Promise<Plan> {
  const { client } = context;
  const { zone, records, record } = await findRecord(context, zoneRef, id);
  if (!EDITABLE.some((type) => type === record.type)) {
    throw refuse(
      `A record of type ${record.type} has several parts. Change it in Cloudflare's dashboard.`,
    );
  }
  const values = settle(
    {
      ...record,
      // Turning the proxy on makes the TTL automatic.
      ...(asked.proxied && { ttl: AUTOMATIC }),
      ...asked,
    },
    zone,
  );
  const { changes, descriptions } = compareRecords(record, values);
  if (descriptions.length === 0) {
    throw refuse("The record is already like that. Nothing was changed.");
  }
  const others = records.filter((each) => each !== record);
  await guardOwnHosts(
    context,
    zone,
    records,
    records.map((each) => (each === record ? { ...record, ...values } : each)),
  );
  guardClash(values, others, zone);
  return {
    description: lines(
      `Now: ${describeRecord(record)}`,
      `Would change: ${descriptions.join("; ")}`,
      values.name === record.name
        ? undefined
        : describeTakeover(values.name, others, zone),
    ),
    apply: async () => ({
      zone: zone.name,
      before: showRecord(record),
      after: showRecord(await updateRecord(client, zone, id, changes)),
    }),
  };
}

export async function planDeletion(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
): Promise<Plan> {
  const { client } = context;
  const { zone, records, record } = await findRecord(context, zoneRef, id);
  const others = records.filter((each) => each !== record);
  await guardOwnHosts(context, zone, records, others);
  return {
    description: `Would delete: ${describeRecord(record)}`,
    async apply() {
      await deleteRecord(client, zone, id);
      return { zone: zone.name, deleted: showRecord(record) };
    },
  };
}
