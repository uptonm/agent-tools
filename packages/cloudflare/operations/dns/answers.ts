import { isAtOrUnder, plainName } from "../names";
import type { Zone } from "../zones";
import type { DnsRecord } from "./records";

/** Which records decide where a name leads, as Cloudflare's name servers work it out. */

const above = (name: string) => name.slice(name.indexOf(".") + 1);

/**
 * The name's own records, or else those of the closest wildcard. A wildcard
 * doesn't reach past a name in between that has records of its own.
 * https://developers.cloudflare.com/dns/manage-dns-records/reference/wildcard-dns-records/
 */
export function answersFor<Record extends Pick<DnsRecord, "name">>(
  name: string,
  records: readonly Record[],
  { name: apex }: Pick<Zone, "name">,
): readonly Record[] {
  const at = (each: string) => records.filter((record) => record.name === each);
  const own = at(name);
  if (own.length > 0) return own;
  let parent = name;
  while (parent !== apex && isAtOrUnder(parent, apex)) {
    parent = above(parent);
    const wildcard = at(`*.${parent}`);
    if (wildcard.length > 0) return wildcard;
    if (at(parent).length > 0) return [];
  }
  return [];
}

/** These count for every name below their own: who answers for it, and who may issue its certificate. */
const REACHES_DOWN = ["NS", "DS", "CAA"];

export type RecordsOf = (zone: Zone) => Promise<readonly DnsRecord[]>;

/** Every record that a host depends on, through all the names it points at. */
export async function traceHost(
  host: string,
  zones: readonly Zone[],
  recordsOf: RecordsOf,
  seen = new Set<string>(),
): Promise<DnsRecord[]> {
  const name = plainName(host);
  if (seen.has(name)) return [];
  seen.add(name);
  const around = zones.filter((zone) => isAtOrUnder(name, zone.name));
  // A name in a zone of its own isn't in the zone above it.
  const depth = Math.max(...around.map((zone) => zone.name.length));

  const found: DnsRecord[] = [];
  for (const zone of around) {
    if (zone.name.length !== depth) continue;
    const records = await recordsOf(zone);
    found.push(
      ...answersFor(name, records, zone),
      ...records.filter(
        (record) =>
          REACHES_DOWN.includes(record.type) && isAtOrUnder(name, record.name),
      ),
    );
  }
  const targets = found.filter(({ type }) => type === "CNAME");
  for (const { content } of targets) {
    found.push(...(await traceHost(content, zones, recordsOf, seen)));
  }
  return found;
}
