import {
  needLocalUser,
  type ProtectClient,
  type ProtectEvent,
} from "../client";
import { cameras, getFromCollection } from "./collections";

const UNITS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** `1h`, `24h`, `7d` or a date, as milliseconds since 1970. Undefined when it's none of those. */
export function parseSince(since: string, now: number): number | undefined {
  const [, amount, unit] = /^(\d+)([smhd])$/.exec(since) ?? [];
  if (amount && unit) {
    return now - Number(amount) * UNITS[unit as keyof typeof UNITS];
  }
  const time = Date.parse(since);
  return Number.isNaN(time) ? undefined : time;
}

const withEvents = (client: ProtectClient) =>
  needLocalUser(client, "read events");

async function listSince(client: ProtectClient, since: string) {
  const { events: read } = withEvents(client);
  const now = Date.now();
  const events = await read(parseSince(since, now) ?? now, now);
  return events.sort((a, b) => (b.start ?? 0) - (a.start ?? 0));
}

export const listEvents = async (
  client: ProtectClient,
  { since, limit }: { since: string; limit: number },
) => ({ events: (await listSince(client, since)).slice(0, limit) });

export const getEvent = async (client: ProtectClient, id: string) =>
  withEvents(client).event(id);

export const EVENT_KINDS = ["motion", "smart"] as const;
type EventKind = (typeof EVENT_KINDS)[number];

const isKind = ({ type, smartDetectTypes }: ProtectEvent, kind: EventKind) =>
  kind === "motion"
    ? type === "motion"
    : type === "smartDetectZone" || (smartDetectTypes?.length ?? 0) > 0;

interface Detections {
  type: EventKind;
  camera?: string | undefined;
  since: string;
  limit: number;
}

export async function listDetections(
  client: ProtectClient,
  { type, camera, since, limit }: Detections,
) {
  const only = camera && (await getFromCollection(client, cameras, camera)).id;
  const events = (await listSince(client, since)).filter(
    (event) => isKind(event, type) && (!only || event.camera === only),
  );
  return { events: events.slice(0, limit) };
}
