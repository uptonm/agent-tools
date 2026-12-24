import { z } from "zod";
import type { CloudflareContext } from "../connect";
import { findZone } from "./zones";

/** What visitors do at a zone, from Cloudflare's analytics. */

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Every query asks about one zone. */
const zoneData = <Schema extends z.ZodType>(zone: Schema) =>
  z.object({ viewer: z.object({ zones: z.array(zone) }) });

const TRAFFIC = `query ($zone: string!, $from: Date!, $to: Date!) {
  viewer {
    zones(filter: { zoneTag: $zone }) {
      days: httpRequests1dGroups(
        limit: 31
        orderBy: [date_ASC]
        filter: { date_geq: $from, date_leq: $to }
      ) {
        dimensions { date }
        sum { requests cachedRequests bytes cachedBytes threats pageViews }
        uniq { uniques }
      }
    }
  }
}`;

const trafficSchema = zoneData(
  z.object({
    days: z.array(
      z.object({
        dimensions: z.object({ date: z.string() }),
        sum: z.object({
          requests: z.number(),
          cachedRequests: z.number(),
          bytes: z.number(),
          cachedBytes: z.number(),
          threats: z.number(),
          pageViews: z.number(),
        }),
        uniq: z.object({ uniques: z.number() }),
      }),
    ),
  }),
);

/** How many, never who. */
export async function getTraffic(
  { client }: CloudflareContext,
  zoneRef: string,
  days: number,
  now = Date.now(),
) {
  const zone = await findZone(client, zoneRef);
  const { viewer } = await client.needing("account-analytics.read").analyze(
    TRAFFIC,
    {
      zone: zone.id,
      from: dayOf(now - (days - 1) * DAY_MS),
      to: dayOf(now),
    },
    trafficSchema,
  );
  const found = viewer.zones[0]?.days ?? [];
  const total = (name: keyof (typeof found)[number]["sum"]) =>
    found.reduce((sum, day) => sum + day.sum[name], 0);
  return {
    zone: zone.name,
    total: {
      requests: total("requests"),
      cachedRequests: total("cachedRequests"),
      bytes: total("bytes"),
      cachedBytes: total("cachedBytes"),
      pageViews: total("pageViews"),
      threats: total("threats"),
    },
    // Somebody who came on two days counts in both, so these can't be added up.
    days: found.map(({ dimensions, sum, uniq }) => ({
      date: dimensions.date,
      ...sum,
      visitors: uniq.uniques,
    })),
  };
}

const EVENTS = `query ($zone: string!, $from: Time!, $to: Time!, $limit: uint64!) {
  viewer {
    zones(filter: { zoneTag: $zone }) {
      events: firewallEventsAdaptive(
        limit: $limit
        orderBy: [datetime_DESC]
        filter: { datetime_geq: $from, datetime_leq: $to }
      ) {
        datetime
        action
        source
        ruleId
        clientIP
        clientCountryName
        clientRequestHTTPHost
        clientRequestPath
        userAgent
      }
    }
  }
}`;

const eventsSchema = zoneData(
  z.object({
    events: z.array(
      z.object({
        datetime: z.string(),
        action: z.string(),
        source: z.string().nullish(),
        ruleId: z.string().nullish(),
        clientIP: z.string().nullish(),
        clientCountryName: z.string().nullish(),
        clientRequestHTTPHost: z.string().nullish(),
        clientRequestPath: z.string().nullish(),
        userAgent: z.string().nullish(),
      }),
    ),
  }),
);

/** Who was stopped or checked at the zone's addresses, newest first. */
export async function listFirewallEvents(
  { client }: CloudflareContext,
  zoneRef: string,
  { hours, limit }: { hours: number; limit: number },
  now = Date.now(),
) {
  const zone = await findZone(client, zoneRef);
  const { viewer } = await client.needing("account-analytics.read").analyze(
    EVENTS,
    {
      zone: zone.id,
      from: new Date(now - hours * 60 * 60 * 1000).toISOString(),
      to: new Date(now).toISOString(),
      limit: limit + 1,
    },
    eventsSchema,
  );
  const found = viewer.zones[0]?.events ?? [];
  const events = found.slice(0, limit).map((each) => ({
    at: each.datetime,
    action: each.action,
    by: each.source ?? null,
    rule: each.ruleId ?? null,
    ip: each.clientIP ?? null,
    country: each.clientCountryName ?? null,
    host: each.clientRequestHTTPHost ?? null,
    path: each.clientRequestPath ?? null,
    userAgent: each.userAgent ?? null,
  }));
  return { zone: zone.name, events, hasMore: found.length > limit };
}
