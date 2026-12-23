import { ToolError } from "@agent-tools/internal";
import type { z } from "zod";
import { type BeszelClient, quote } from "../client";

export const INTERVALS = ["1m", "10m", "20m", "120m", "480m"] as const;
export type Interval = (typeof INTERVALS)[number];

const HOUR_MS = 3_600_000;
const UNIT_MS = { s: 1000, m: 60_000, h: HOUR_MS, d: 24 * HOUR_MS };

/** The coarsest samples that still cover the window densely. */
function intervalFor(windowMs: number): Interval {
  if (windowMs <= 2 * HOUR_MS) return "1m";
  if (windowMs <= 8 * HOUR_MS) return "10m";
  if (windowMs <= 24 * HOUR_MS) return "20m";
  if (windowMs <= 120 * HOUR_MS) return "120m";
  return "480m";
}

/** Reads `30m`, `6h`, `2d` or an ISO 8601 time. */
function parseSince(since: string, now: number): Date {
  const [, amount, unit] = since.trim().match(/^(\d+)([smhd])$/) ?? [];
  const time = unit
    ? now - Number(amount) * UNIT_MS[unit as keyof typeof UNIT_MS]
    : Date.parse(since);
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) {
    throw new ToolError(
      "invalid_input",
      `since must look like 30m, 6h, 2d or an ISO 8601 time, not "${since}".`,
    );
  }
  return date;
}

export interface Window {
  readonly since: Date;
  readonly interval: Interval;
  readonly max: number;
}

export function windowFrom(
  { since, max }: { since: string; max: number },
  interval?: Interval,
): Window {
  const now = Date.now();
  const start = parseSince(since, now);
  return {
    since: start,
    interval: interval ?? intervalFor(now - start.getTime()),
    max,
  };
}

/** A system's samples in the window, oldest first. When there are too many, the newest win. */
export async function listSamples<Sample extends z.ZodType>(
  client: BeszelClient,
  collection: "system_stats" | "container_stats",
  schema: Sample,
  systemId: string,
  { since, interval, max }: Window,
) {
  // PocketBase compares dates as text, in its own format.
  const start = since.toISOString().replace("T", " ");
  const samples = await client.list(collection, schema, {
    // One more than asked for shows whether anything was left out.
    limit: max + 1,
    filter: `system=${quote(systemId)} && type="${interval}" && created>=${quote(start)}`,
    sort: "-created",
  });
  return {
    samples: samples.slice(0, max).reverse(),
    truncated: samples.length > max,
  };
}
