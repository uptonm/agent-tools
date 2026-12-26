import { z } from "zod";
import { parseUsageAddress } from "./usage-address";
import { readUsageSocket } from "./usage-client";

export type UsageDays = 7 | 30;

const provider = z.enum([
  "claude",
  "codex",
  "grok",
  "cursor",
  "opencode",
  "antigravity",
  "pi",
  "muse",
  "githubCopilot",
]);
const count = z.int().nonnegative();
const usd = z.number().nonnegative();
const day = z.iso.date();
const timestamp = z.iso.datetime({ offset: true });
const snapshot = z.object({
  days: z.union([z.literal(7), z.literal(30)]),
  sinceDay: day,
  untilDay: day,
  readAt: timestamp,
  cacheSavingsStatus: z.enum(["complete", "partial", "unavailable"]),
  cacheSavingsUsd: z.number().nullable(),
  incompleteSources: count,
  pendingAccess: count,
  providers: z.array(z.object({ provider, sessions: count })),
  rows: z.array(
    z.object({
      day,
      provider,
      model: z
        .string()
        .max(128)
        .regex(
          /^[A-Za-z0-9][A-Za-z0-9_.+-]*(?:\/[A-Za-z0-9][A-Za-z0-9_.+-]*)?(?::[A-Za-z0-9][A-Za-z0-9_.+-]*)?$/,
        )
        .nullable(),
      costUsd: usd,
      records: count,
      unpricedRecords: count,
      uncachedInputTokens: count,
      cachedInputTokens: count,
      cacheCreationTokens: count,
      outputTokens: count,
    }),
  ),
});

export const usageHistoryResult = z.discriminatedUnion("status", [
  z.object({
    status: z.enum(["fresh", "stale"]),
    snapshot,
  }),
  z.object({
    status: z.literal("unavailable"),
    reason: z.enum([
      "scanning",
      "no-history",
      "source-unavailable",
      "relay-needs-update",
    ]),
  }),
]);
export type UsageHistory = z.output<typeof usageHistoryResult>;

export async function readUsageHistory(
  address: string,
  days: UsageDays,
): Promise<UsageHistory> {
  const raw = await readUsageSocket(parseUsageAddress(address), days);
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { status: "unavailable", reason: "source-unavailable" };
  }
  const result = usageHistoryResult.safeParse(json);
  if (result.success) {
    if (
      result.data.status === "unavailable" ||
      result.data.snapshot.days === days
    ) {
      return result.data;
    }
  }
  const legacy = z.object({
    cached: z.literal(true),
    providers: z.array(z.unknown()),
  });
  return {
    status: "unavailable",
    reason: legacy.safeParse(json).success
      ? "relay-needs-update"
      : "source-unavailable",
  };
}
