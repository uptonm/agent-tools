import {
  ALREADY,
  lines,
  type Plan,
  pathPart,
  refuse,
} from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareContext } from "../connect";
import { ownHostsIn } from "./own";
import { refuseOwn } from "./refuse-own";
import { findZone, type Zone } from "./zones";

/** How Cloudflare treats a whole zone: encryption, security and caching. */

/** What a tool may change, with the values that it takes. */
export const CHANGEABLE = {
  ssl: ["off", "flexible", "full", "strict"],
  always_use_https: ["on", "off"],
  automatic_https_rewrites: ["on", "off"],
  min_tls_version: ["1.0", "1.1", "1.2", "1.3"],
  security_level: ["essentially_off", "low", "medium", "high", "under_attack"],
  /** In seconds. 0 leaves it to the site. */
  browser_cache_ttl: undefined,
  websockets: ["on", "off"],
} as const;
export type Changeable = keyof typeof CHANGEABLE;

/** What else is worth knowing about a zone. */
const SHOWN = [
  ...Object.keys(CHANGEABLE),
  "development_mode",
  "cache_level",
  "always_online",
  "browser_check",
  "email_obfuscation",
  "tls_1_3",
  "http3",
  "ipv6",
];

/** What each of these would do to visitors of our own hosts. */
const HARMFUL: Partial<Record<Changeable, Record<string, string>>> = {
  ssl: {
    off: "without encryption it can't be reached",
    flexible: "with this it would redirect in circles",
  },
  security_level: {
    under_attack: "this would stop every program that opens it",
  },
};

const settingSchema = z.object({
  id: z.string(),
  value: z.unknown(),
  editable: z.boolean().nullish(),
  modified_on: z.string().nullish(),
  /** Seconds until development mode ends by itself. */
  time_remaining: z.number().nullish(),
});

const pathOf = (zone: Zone, setting = "") =>
  `/zones/${pathPart(zone.id)}/settings${setting && `/${pathPart(setting)}`}`;

export async function getZoneSettings(
  { client }: CloudflareContext,
  zoneRef: string,
) {
  const zone = await findZone(client, zoneRef);
  const settings = await client
    .needing("zone-settings.read")
    .get(pathOf(zone), z.array(settingSchema));
  const shown = settings.filter(({ id }) => SHOWN.includes(id));
  return {
    zone: zone.name,
    settings: Object.fromEntries(shown.map(({ id, value }) => [id, value])),
  };
}

async function planSetting(
  { client }: CloudflareContext,
  zone: Zone,
  setting: string,
  value: string | number,
  note?: string,
): Promise<Plan> {
  const allowed = client.needing("zone-settings.write");
  const path = pathOf(zone, setting);
  const now = await allowed.get(path, settingSchema);
  if (String(now.value) === String(value)) throw refuse(ALREADY);
  if (now.editable === false) {
    throw refuse(`Cloudflare doesn't let ${setting} be changed in this zone.`);
  }
  return {
    description: lines(
      `Now: ${setting} is ${now.value} for all of ${zone.name}`,
      `Then: ${value}`,
      note,
    ),
    async apply() {
      const saved = await allowed.change(
        "PATCH",
        path,
        { value },
        settingSchema,
      );
      return {
        zone: zone.name,
        setting,
        before: now.value,
        after: saved.value,
      };
    },
  };
}

function readValue(setting: Changeable, value: string): string | number {
  const values: readonly string[] | undefined = CHANGEABLE[setting];
  if (values) {
    if (values.includes(value)) return value;
    throw refuse(`${setting} takes ${values.join(", ")}.`);
  }
  if (/^\d{1,8}$/.test(value)) return Number(value);
  throw refuse(
    `${setting} takes a number of seconds. 0 leaves it to the site.`,
  );
}

export async function planZoneSetting(
  context: CloudflareContext,
  zoneRef: string,
  setting: Changeable,
  given: string,
): Promise<Plan> {
  const zone = await findZone(context.client, zoneRef);
  const value = readValue(setting, given);
  const harm = HARMFUL[setting]?.[value];
  const [own] = await ownHostsIn(context, zone);
  if (harm && own) throw refuseOwn(own, harm);
  return planSetting(
    context,
    zone,
    setting,
    value,
    harm && `Careful: ${harm}.`,
  );
}

/** Skips the cache, so that a change to a site shows at once. */
export async function planDevelopmentMode(
  context: CloudflareContext,
  zoneRef: string,
  state: "on" | "off",
): Promise<Plan> {
  const zone = await findZone(context.client, zoneRef);
  return planSetting(
    context,
    zone,
    "development_mode",
    state,
    state === "on" ? "It ends by itself after 3 hours." : undefined,
  );
}
