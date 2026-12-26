import { providerOf } from "../../../../design/worker-provider";
import type { SelectionInputs } from "../../../../queue/selection";

type ProviderUsage = SelectionInputs["usage"][number];

const MINUTE = 60_000;
const STALE_AFTER = 30 * MINUTE;

type Pace = "Ahead of pace" | "On pace" | "Behind pace" | "Pace unavailable";

export type UsageRoom =
  | { status: "fresh"; left: number; pace: Pace }
  | { status: "missing" | "stale" };

function statusOf({ checkedAt, windows }: ProviderUsage, now: number) {
  if (!checkedAt || windows.length === 0) return "missing";
  return now - Date.parse(checkedAt) >= STALE_AFTER ||
    windows.some(({ resetsAt }) => resetsAt && Date.parse(resetsAt) <= now)
    ? "stale"
    : "fresh";
}

function paceOf({ checkedAt, windows }: ProviderUsage) {
  return windows.map(({ remainingPercent, resetsAt, windowDurationMins }) => {
    if (!checkedAt || !resetsAt || !windowDurationMins) return undefined;
    const expectedLeft =
      (100 * (Date.parse(resetsAt) - Date.parse(checkedAt))) /
      (windowDurationMins * MINUTE);
    if (expectedLeft < 0 || expectedLeft > 100) return undefined;
    return expectedLeft - remainingPercent;
  });
}

export function usageRoom(usage: readonly ProviderUsage[], now: Date) {
  const byProvider = Map.groupBy(
    usage,
    ({ provider }) => providerOf(provider).id,
  );
  return new Map<string, UsageRoom>(
    [...byProvider].map(([provider, reports]) => {
      const statuses = reports.map((report) => statusOf(report, now.getTime()));
      if (statuses.includes("stale")) return [provider, { status: "stale" }];
      if (statuses.includes("missing"))
        return [provider, { status: "missing" }];
      const gaps = reports.flatMap(paceOf);
      // The usage report rounds percentages to two decimal places.
      const pace: Pace = gaps.some((gap) => gap !== undefined && gap >= 0.01)
        ? "Ahead of pace"
        : gaps.includes(undefined)
          ? "Pace unavailable"
          : gaps.some((gap) => gap !== undefined && gap <= -0.01)
            ? "Behind pace"
            : "On pace";
      const left = Math.min(
        ...reports.flatMap(({ windows }) =>
          windows.map(({ remainingPercent }) => remainingPercent),
        ),
      );
      return [provider, { status: "fresh", left, pace }];
    }),
  );
}
