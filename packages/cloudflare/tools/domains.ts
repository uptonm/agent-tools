import { z } from "zod";
import {
  defineCloudflareChange,
  defineCloudflareTool,
} from "../cloudflare-tool";
import { planPurge } from "../operations/cache";
import { listCertificates, listRegistrations } from "../operations/domains";
import {
  CHANGEABLE,
  type Changeable,
  getZoneSettings,
  planDevelopmentMode,
  planZoneSetting,
} from "../operations/zone-settings";
import { limit, onOff, someOf, text, webAddress, zoneRef } from "./inputs";

/** Domains, and how Cloudflare treats all of one. */

const settingNames = Object.keys(CHANGEABLE) as [Changeable, ...Changeable[]];

export const domainTools = [
  defineCloudflareTool({
    name: "cloudflare_list_domain_registrations",
    description:
      "List the domains that were bought at Cloudflare: when each one ends, and whether it renews itself. A domain that was bought elsewhere isn't in it.",
    effect: "read",
    input: z.strictObject({ limit: limit(50) }),
    run: (input, context) => listRegistrations(context, input.limit),
  }),
  defineCloudflareTool({
    name: "cloudflare_list_certificates",
    description:
      "List a zone's certificates: for which names, until when, and what went wrong with one.",
    effect: "read",
    input: z.strictObject({ zone: zoneRef, limit: limit(50) }),
    run: (input, context) => listCertificates(context, input.zone, input.limit),
  }),
  defineCloudflareTool({
    name: "cloudflare_get_zone_settings",
    description:
      "Get how Cloudflare treats a zone: encryption, HTTPS, security level, caching and development mode.",
    effect: "read",
    input: z.strictObject({ zone: zoneRef }),
    run: ({ zone }, context) => getZoneSettings(context, zone),
  }),
  defineCloudflareChange({
    name: "cloudflare_change_zone_setting",
    description:
      "Change one setting for a whole zone. Refuses what would cut off Agent Tools itself. Without confirm: true, it shows the setting as it is now.",
    effect: "destructive",
    careful: "Can break a site",
    input: z.strictObject({
      zone: zoneRef,
      setting: z.enum(settingNames),
      value: text().describe(
        `ssl: ${CHANGEABLE.ssl.join(", ")}. min_tls_version: ${CHANGEABLE.min_tls_version.join(", ")}. security_level: ${CHANGEABLE.security_level.join(", ")}. browser_cache_ttl: seconds, or 0 to leave it to the site. The others: on, off.`,
      ),
    }),
    action: ({ zone, setting, value }) =>
      `set ${setting} to ${value} for all of ${zone}`,
    plan: ({ zone, setting, value }, context) =>
      planZoneSetting(context, zone, setting, value),
  }),
  defineCloudflareChange({
    name: "cloudflare_set_development_mode",
    description:
      "Turn a zone's development mode on or off. While it's on, Cloudflare's cache is skipped, so changes to a site show at once. It ends by itself after 3 hours. Needs confirm: true.",
    effect: "destructive",
    careful: false,
    input: z.strictObject({ zone: zoneRef, state: onOff }),
    action: ({ zone, state }) => `turn development mode ${state} for ${zone}`,
    plan: ({ zone, state }, context) =>
      planDevelopmentMode(context, zone, state),
  }),
  defineCloudflareChange({
    name: "cloudflare_purge_cache",
    description:
      "Clear some addresses, or everything of a zone, from Cloudflare's cache, so visitors get the newest version. Needs confirm: true.",
    effect: "destructive",
    careful: "Can slow a site",
    input: z
      .strictObject({
        zone: zoneRef,
        addresses: someOf(webAddress(), 30)
          .optional()
          .describe(
            "Whole addresses, such as https://www.example.com/style.css, with commas between them. 30 at most.",
          ),
        everything: z
          .boolean()
          .default(false)
          .describe("Clears the whole zone instead."),
      })
      .refine(
        ({ addresses, everything }) => (addresses !== undefined) !== everything,
        "Send either addresses or everything.",
      ),
    action: ({ zone, addresses }) =>
      addresses
        ? `clear ${addresses.length} address(es) from the cache of ${zone}`
        : `clear the whole cache of ${zone}`,
    plan: ({ zone, addresses }, context) => planPurge(context, zone, addresses),
  }),
];
