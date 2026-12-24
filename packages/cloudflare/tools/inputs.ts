import { z } from "zod";
import { EDITABLE } from "../operations/dns/change";
import { hostOf } from "../operations/own";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

/** A name for something new. On one line, so that it can't pass for more of what the owner is shown. */
export const newName = (help: string) =>
  text()
    .max(200)
    .regex(/^[^\p{Cc}\u2028\u2029]+$/u, "Must be on one line.")
    .describe(help);

export const zoneRef = text().describe(
  "The zone's exact name, such as example.com, or its ID.",
);

export const recordId = z
  .string()
  .trim()
  .regex(/^[0-9a-f]{32}$/, "Must be a record's ID, of 32 characters.")
  .describe("The record's ID, from cloudflare_list_dns_records.");

export const editableType = z.enum(EDITABLE);

export const recordName = text().describe(
  "The full name, such as www.example.com. Starts with *. for a wildcard.",
);

export const recordContent = text().describe(
  "Where it leads: an address, a host name, or the text of a TXT record.",
);

const SWITCH = { on: true, off: false };

/** Words, because a CLI flag can't say false. */
export const proxied = z
  .enum(["on", "off"])
  .transform((word) => SWITCH[word])
  .optional()
  .describe("Whether visitors go through Cloudflare. A, AAAA and CNAME only.");

export const ttl = z
  .int()
  .refine((seconds) => seconds === 1 || (seconds >= 60 && seconds <= 86_400), {
    message: "Must be 1 for automatic, or 60 to 86400 seconds.",
  })
  .optional()
  .describe("In seconds, from 60 to 86400, or 1 for automatic.");

export const priority = z
  .int()
  .min(0)
  .max(65_535)
  .optional()
  .describe("For MX records only. The lowest is tried first.");

export const limit = (byDefault: number, max = 500) =>
  z
    .int()
    .min(1)
    .max(max)
    .default(byDefault)
    .describe("How many to return at most.");

/** Words, because a CLI flag can't say false. */
export const onOff = z.enum(["on", "off"]);

export const isOn = (word: "on" | "off" | undefined) =>
  word === undefined ? undefined : word === "on";

/** Drops what wasn't given, so that spreading it over what's there changes nothing. */
export const given = <Values extends object>(values: Values) =>
  Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as { [Key in keyof Values]?: NonNullable<Values[Key]> };

const LABEL = "[a-z0-9_]([a-z0-9_-]*[a-z0-9])?";
const HOST = `(\\*\\.)?(${LABEL}\\.)+${LABEL}`;
/** Nothing that ends a value in Cloudflare's rules, or that stands for something else there. */
const PATH = "(/[A-Za-z0-9._~!$&'()+,;=:@%/-]*)?";

/** `https://Wiki.Example.com/` becomes `wiki.example.com`. Case matters in a path. */
function plainAddress(address: string): string {
  const bare = address.trim().replace(/^https?:\/\//i, "");
  const [host = ""] = bare.split("/");
  const path = bare.slice(host.length);
  return `${hostOf(host)}${path === "/" ? "" : path}`;
}

const addressLike = (pattern: string, message: string) =>
  z
    .string()
    .max(1_000)
    .transform(plainAddress)
    .pipe(z.string().regex(new RegExp(`^${pattern}$`), message));

/** A host name with a path or without: `wiki.example.com/admin`. */
export const address = () =>
  addressLike(
    `${HOST}${PATH}`,
    "Must be an address such as www.example.com or www.example.com/admin.",
  );

/** One host name, and maybe a path that ends in a star: `www.example.com/blog/*`. */
export const redirectedAddress = () =>
  addressLike(
    `(${LABEL}\\.)+${LABEL}${PATH}(/\\*)?`,
    "Must be an address such as old.example.com, old.example.com/page or old.example.com/blog/*.",
  );

export const hostName = () =>
  addressLike(HOST, "Must be a host name, such as app.example.com.");

/** Nothing in it that Cloudflare's rules would read as more than text. */
export const webAddress = () =>
  z
    .url({
      protocol: /^https?$/,
      error: "Must be a whole address, with https://.",
    })
    .regex(/^[^\s"\\]+$/, "Can't have spaces, quotes or backslashes in it.");

const split = (text: string) =>
  text
    .split(",")
    .map((each) => each.trim())
    .filter(Boolean);

/** Several values in one text, because inputs are flat. An empty one is an empty list. */
export const list = <Item extends z.ZodType<string, string>>(
  item: Item,
  most = 50,
) => z.string().transform(split).pipe(z.array(item).max(most));

/** The same, with at least one. */
export const someOf = <Item extends z.ZodType<string, string>>(
  item: Item,
  most = 50,
) => z.string().transform(split).pipe(z.array(item).min(1).max(most));

const country = z
  .string()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9]$/, "Must be a country's two letters, such as NL.");
const ipOrRange = z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()]);

export const countries = () => list(country);
export const ips = () => list(ipOrRange);
export const emails = () => list(z.email());
export const emailDomains = () =>
  list(
    z
      .string()
      .toLowerCase()
      .regex(new RegExp(`^(${LABEL}\\.)+${LABEL}$`), "Must be a domain."),
  );

/** The ID that Cloudflare gives a rule. */
export const ruleId = (listedBy: string) =>
  z
    .string()
    .trim()
    .regex(/^[0-9a-f]{32}$/, "Must be a rule's ID, of 32 characters.")
    .describe(`The rule's ID, from ${listedBy}.`);
