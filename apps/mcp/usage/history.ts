import { ToolError } from "@agent-tools/internal";
import { t3Code } from "@agent-tools/t3-code";
import {
  type UsageDays,
  type UsageHistory,
  usageHistoryResult,
} from "@agent-tools/t3-code/usage-history";
import { settingsOf } from "../connect/saved";
import { runOnHomeBox } from "../home-box/call";

export type PageUsageHistory =
  | UsageHistory
  | {
      status: "unavailable";
      reason:
        | "no-address"
        | "invalid-address"
        | "home-connection"
        | "home-connection-needs-update";
    };

/** The cached, projected history used by the Usage page and tool. */
export async function readPageUsageHistory(
  userId: string,
  days: UsageDays,
): Promise<PageUsageHistory> {
  try {
    const { usageAddress } = await settingsOf(userId, t3Code);
    if (!usageAddress) return { status: "unavailable", reason: "no-address" };
    const report = await runOnHomeBox(
      userId,
      { kind: "t3-usage-history", address: usageAddress, days },
      { name: "T3 Code usage history", isRead: true },
    );
    const parsed = usageHistoryResult.safeParse(report);
    if (
      parsed.success &&
      (parsed.data.status === "unavailable" ||
        parsed.data.snapshot.days === days)
    )
      return parsed.data;
  } catch (error) {
    if (error instanceof ToolError) {
      if (error.code === "home_box_outdated") {
        return {
          status: "unavailable",
          reason: "home-connection-needs-update",
        };
      }
      if (error.code === "invalid_input") {
        return { status: "unavailable", reason: "invalid-address" };
      }
      if (error.code === "upstream") {
        return { status: "unavailable", reason: "source-unavailable" };
      }
    }
    return { status: "unavailable", reason: "home-connection" };
  }
  return { status: "unavailable", reason: "source-unavailable" };
}
