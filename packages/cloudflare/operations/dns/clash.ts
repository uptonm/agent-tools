import { isAtOrUnder } from "../names";
import type { Zone } from "../zones";
import type { DnsRecord, RecordValues } from "./records";

const ADDRESSES = ["A", "AAAA", "CNAME"];

/** Cloudflare may put quotes around text. */
const plainText = (content: string) => content.replace(/^"|"$/g, "");

/** Mail servers ignore both when a name has two of these. */
const policyOf = ({ type, content }: Pick<DnsRecord, "type" | "content">) =>
  type === "TXT"
    ? plainText(content)
        .match(/^v=(spf1|DMARC1)\b/i)?.[1]
        ?.toLowerCase()
    : undefined;

interface Clash {
  why: string;
  with: DnsRecord;
}

/**
 * Why a record can't be next to one of the others. Stricter than Cloudflare,
 * which takes a second address for a name and then splits its visitors.
 */
export function findClash(
  record: RecordValues,
  others: readonly DnsRecord[],
  { name: apex }: Zone,
): Clash | undefined {
  const { type, name } = record;
  // At the zone's own name, Cloudflare answers for a CNAME itself, so mail and text can be next to it.
  const isAlone = (one: string, other: string) =>
    one === "CNAME" && (name !== apex || ADDRESSES.includes(other));

  for (const other of others) {
    const { type: otherType } = other;
    const clash = (why: string) => ({ why, with: other });
    if (
      otherType === "NS" &&
      other.name !== apex &&
      isAtOrUnder(name, other.name)
    ) {
      return clash(
        `${other.name} is handed over to other name servers, so a record here would do nothing`,
      );
    }
    if (other.name !== name) continue;
    if (isAlone(type, otherType) || isAlone(otherType, type)) {
      return clash(
        `${name} already has a record of type ${otherType}, and a CNAME has to be the only one`,
      );
    }
    if (type !== otherType) continue;
    if (ADDRESSES.includes(type)) {
      return clash(
        `${name} already has a record of type ${type}, and a second one would split its visitors`,
      );
    }
    if (plainText(record.content) === plainText(other.content)) {
      return clash(`${name} already has this ${type} record`);
    }
    if (policyOf(record) && policyOf(record) === policyOf(other)) {
      return clash(
        `${name} already has a record of this kind, and mail servers ignore both when there are two`,
      );
    }
  }
  return undefined;
}
