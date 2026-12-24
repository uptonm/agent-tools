import { createHmac } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import { ipAddress } from "@vercel/functions";
import { settings } from "./settings";

/** The first three groups of an IPv6 address. One customer often has all that follow. */
function prefixOf(address: string): string {
  const [start = "", end] = address.split("::");
  const groups = start ? start.split(":") : [];
  const after = end ? end.split(":") : [];
  const missing = end === undefined ? 0 : 8 - groups.length - after.length;
  return [...groups, ...Array(Math.max(missing, 0)).fill("0"), ...after]
    .slice(0, 3)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":");
}

/**
 * Tells one network from another, without saving where somebody is. The address
 * is Vercel's own finding: it overwrites what a sender claims.
 */
export function networkOf(request: Request): string {
  const address = ipAddress(request)?.replace(/^::ffff:(?=\d+\.)/i, "") ?? "";
  const network = isIPv4(address)
    ? address
    : isIPv6(address)
      ? prefixOf(address)
      : "unknown";
  return createHmac("sha256", settings().KEY_ENCRYPTION_KEY)
    .update(JSON.stringify(["network", network]))
    .digest("base64url");
}
