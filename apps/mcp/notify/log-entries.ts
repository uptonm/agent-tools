import type { NotificationEntry } from "../db/notifications";
import type { NotificationReason } from "../db/schema/notifications";

export const reasons = {
  question: { label: "Question", tone: "info" },
  approval: { label: "Approval", tone: "accent" },
  test: { label: "Test", tone: "success" },
  access: { label: "Access", tone: "warning" },
} as const satisfies Record<
  NotificationReason,
  { label: string; tone: string }
>;

export const reasonOptions = [
  "question",
  "approval",
  "test",
  "access",
] as const;
export const outcomes = [
  "Delivered",
  "Partial",
  "Failed",
  "Opened",
  "Answered",
  "Withdrawn",
  "Superseded",
  "Expired",
  "Any failure",
] as const;

export const deviceOutcome = {
  sent: "Delivered",
  ended: "Subscription expired",
  failed: "Push unavailable",
} as const;

export function deliveryOf({
  deliveries,
  openedAt,
  answered,
  withdrawn,
  superseded,
  expired,
  approvalStatus,
}: NotificationEntry) {
  const sent = deliveries.filter(({ result }) => result === "sent");
  const failed = deliveries.filter(({ result }) => result !== "sent");
  const total = deliveries.length;
  const outcome =
    expired || approvalStatus === "expired"
      ? "Expired"
      : superseded
        ? "Superseded"
        : withdrawn
          ? "Withdrawn"
          : sent.length === 0
            ? "Failed"
            : failed.length > 0
              ? "Partial"
              : answered
                ? "Answered"
                : openedAt
                  ? "Opened"
                  : "Delivered";
  const expiredDevices = failed.filter(({ result }) => result === "ended");
  const outage = failed.some(({ result }) => result === "failed");
  const problems = [
    ...expiredDevices.map(({ name }) => `${name} expired`),
    ...(outage ? ["Push unavailable"] : []),
    ...(total === 0 ? ["No devices enabled"] : []),
  ];
  return {
    outcome,
    failed: failed.length > 0 || total === 0,
    count: `${sent.length}/${total}`,
    delivered: sent.length,
    total,
    problems: problems.join(" · "),
    sounded: sent.some(({ loud }) => loud),
  };
}

export function titleOf({ title, text, reason }: NotificationEntry) {
  const label = reasons[reason].label;
  if (title === label || title === "Task" || title === "Tasks")
    return text.replace(/^asks: “(.*)”$/su, "$1");
  return title.replace(/^(Approval|Question|Task): /u, "");
}

export function requestOf(entry: NotificationEntry) {
  if (entry.context) return entry.context;
  if (entry.path.startsWith("/approvals/")) return reasons[entry.reason].label;
  return entry.path === "/tasks" ? "Tasks" : "Notifications";
}

export function selectedFilters(
  params: Record<string, string | string[] | undefined>,
): Filters {
  return {
    reason: reasonOptions.find((reason) => reason === params.reason) ?? "",
    outcome: outcomes.find((outcome) => outcome === params.outcome) ?? "",
    q: typeof params.q === "string" ? params.q.trim().slice(0, 200) : "",
  };
}

export interface Filters {
  reason: NotificationReason | "";
  outcome: (typeof outcomes)[number] | "";
  q: string;
}

export function matchingEntries(
  entries: NotificationEntry[],
  filters: Filters,
) {
  const query = filters.q.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filters.reason && entry.reason !== filters.reason) return false;
    const { outcome, failed } = deliveryOf(entry);
    if (
      filters.outcome === "Any failure"
        ? !failed
        : filters.outcome && filters.outcome !== outcome
    )
      return false;
    return [
      titleOf(entry),
      entry.from ?? "Agent Tools",
      requestOf(entry),
      reasons[entry.reason].label,
    ].some((part) => part.toLowerCase().includes(query));
  });
}
