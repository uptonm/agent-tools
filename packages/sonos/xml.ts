import { XMLParser } from "fast-xml-parser";
import { z } from "zod";

/** Elements that can come more than once, so one alone is still a list. */
const LISTS = new Set([
  "ZoneGroup",
  "ZoneGroupMember",
  "container",
  "item",
  "Alarm",
  "Service",
]);

/** Everything stays text. Attributes start with `@`, and prefixes like `dc:` go. */
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  parseTagValue: false,
  removeNSPrefix: true,
  htmlEntities: true,
  isArray: (name) => LISTS.has(String(name)),
});

/** Undefined when it isn't XML. */
export function parseXml(text: string): unknown {
  try {
    return parser.parse(text);
  } catch {
    return undefined;
  }
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

export const escapeXml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);

/** Reads XML that a speaker sent as text inside other XML. */
export const xmlOf = <Schema extends z.ZodType>(schema: Schema) =>
  z.string().transform(parseXml).pipe(schema);

/** Sonos says 1 and 0. */
export const flag = z.enum(["0", "1"]).transform((value) => value === "1");

export const wholeNumber = z.coerce.number().pipe(z.int());
