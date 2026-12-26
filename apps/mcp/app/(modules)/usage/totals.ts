import type { UsageHistory } from "@agent-tools/t3-code/usage-history";
import { providerOf } from "../../../design/worker-provider";

export type Snapshot = Extract<UsageHistory, { snapshot: unknown }>["snapshot"];
export type Bucket = Snapshot["rows"][number];
export type Totals = Omit<Bucket, "day" | "provider" | "model">;

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const quantity = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const dayLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const dateLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export const dollars = (value: number) => money.format(value);
export const tokens = (value: number) => quantity.format(value);
export const shortDay = (day: string) => dayLabel.format(new Date(day));
export const period = (first: string, last: string) =>
  dateLabel.formatRange(new Date(first), new Date(last));
export const ratio = (amount: number, total: number) =>
  total > 0 ? (amount / total) * 100 : 0;
export const share = (amount: number, total: number) =>
  total > 0 ? `${ratio(amount, total).toFixed(1)}%` : "—";

export function daysOf({ sinceDay, untilDay, days }: Snapshot) {
  const first = Date.parse(sinceDay);
  const last = Date.parse(untilDay);
  return Array.from({ length: days }, (_, index) => first + index * 86_400_000)
    .filter((time) => time <= last)
    .map((time) => new Date(time).toISOString().slice(0, 10));
}

export function sum(rows: Bucket[]): Totals {
  const total: Totals = {
    costUsd: 0,
    records: 0,
    unpricedRecords: 0,
    cachedInputTokens: 0,
    uncachedInputTokens: 0,
    cacheCreationTokens: 0,
    outputTokens: 0,
  };
  for (const row of rows) {
    total.costUsd += row.costUsd;
    total.records += row.records;
    total.unpricedRecords += row.unpricedRecords;
    total.cachedInputTokens += row.cachedInputTokens;
    total.uncachedInputTokens += row.uncachedInputTokens;
    total.cacheCreationTokens += row.cacheCreationTokens;
    total.outputTokens += row.outputTokens;
  }
  return total;
}

// Cache writes are a separate input bucket in the history report.
export const uncached = (total: Totals) =>
  total.uncachedInputTokens + total.cacheCreationTokens;
export const processed = (total: Totals) =>
  uncached(total) + total.cachedInputTokens + total.outputTokens;

export function grouped<Key>(
  rows: Bucket[],
  keyOf: (row: Bucket) => Key,
): Map<Key, Bucket[]> {
  const groups = new Map<Key, Bucket[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

export function providerTotals(snapshot: Snapshot) {
  const byProvider = grouped(snapshot.rows, (row) => row.provider);
  const sessions = new Map(
    snapshot.providers.map((entry) => [entry.provider, entry.sessions]),
  );
  return [...new Set([...sessions.keys(), ...byProvider.keys()])]
    .map((id) => ({
      provider: { ...providerOf(id), id },
      sessions: sessions.get(id),
      total: sum(byProvider.get(id) ?? []),
    }))
    .sort((a, b) => b.total.costUsd - a.total.costUsd);
}
