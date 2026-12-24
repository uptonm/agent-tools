import type { Zone } from "../zones";
import { answersFor } from "./answers";
import { AUTOMATIC, type DnsRecord, type RecordValues } from "./records";

/** How a change reads in a refusal, for the person who has to say yes to it. */

const ttlOf = (ttl: number) =>
  ttl === AUTOMATIC ? "automatic" : `${ttl} seconds`;

/** `CNAME www.example.com → example.net, proxied, TTL automatic` */
export function describeRecord(record: RecordValues): string {
  const { type, name, content, proxied, ttl, priority, comment } = record;
  return [
    `${type} ${name} → ${content}`,
    proxied ? "proxied" : "not proxied",
    `TTL ${ttlOf(ttl)}`,
    ...(priority == null ? [] : [`priority ${priority}`]),
    ...(comment ? [`comment "${comment}"`] : []),
  ].join(", ");
}

const VALUES: {
  [Key in Exclude<keyof RecordValues, "type">]: (
    value: RecordValues[Key],
  ) => string;
} = {
  name: (name) => name,
  content: (content) => content,
  proxied: (proxied) => (proxied ? "on" : "off"),
  ttl: ttlOf,
  priority: (priority) => String(priority ?? "none"),
  comment: (comment) => (comment ? `"${comment}"` : "none"),
};

/** What differs, as the values to send and as text: `content from example.net to example.org`. */
export function compareRecords(before: RecordValues, after: RecordValues) {
  const changes: Partial<RecordValues> = {};
  const descriptions: string[] = [];
  function compare<Key extends keyof typeof VALUES>(key: Key): void {
    const [from, to] = [VALUES[key](before[key]), VALUES[key](after[key])];
    if (from === to) return;
    changes[key] = after[key];
    descriptions.push(`${key} from ${from} to ${to}`);
  }
  compare("name");
  compare("content");
  compare("proxied");
  compare("ttl");
  compare("priority");
  compare("comment");
  return { changes, descriptions };
}

/** Set when the name leads somewhere already, through a wildcard. */
export function describeTakeover(
  name: string,
  others: readonly DnsRecord[],
  zone: Zone,
): string | undefined {
  const [wildcard] = answersFor(name, others, zone).filter(
    (record) => record.name !== name,
  );
  return (
    wildcard &&
    `This takes ${name} over from ${describeRecord(wildcard)}, which answers for it now.`
  );
}
