import { z } from "zod";
import { EDITABLE } from "../operations/dns/change";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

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
