import type { Via } from "../db/schema/activity";

export const views = [
  { id: "all", label: "All" },
  { id: "writes", label: "Writes" },
  { id: "approvals", label: "Approvals" },
  { id: "failed", label: "Failures" },
  { id: "open", label: "Open" },
] as const;

export const verdict = {
  running: "Running",
  open: "No end yet",
  waiting: "Needs approval",
  approved: "Approved",
  requested: "Approval requested",
  denied: "Denied",
  expired: "Expired",
  cancelled: "Cancelled",
  failed: "Failed",
  preview: "Previewed",
  done: "Succeeded",
} as const;

export type Outcome = keyof typeof verdict;

export type View = (typeof views)[number]["id"];

export interface Chosen {
  via?: Via | undefined;
  view?: View | undefined;
  actor?: string | undefined;
  connector?: string | undefined;
  notActor?: string | undefined;
  notConnector?: string | undefined;
  notVia?: Via | undefined;
  filters?: "all" | undefined;
  q?: string | undefined;
  show?: "changes" | undefined;
}

export function readChosen(params: Record<string, unknown>): Chosen {
  const {
    via,
    view,
    actor,
    connector,
    q,
    show,
    notVia,
    notActor,
    notConnector,
    filters,
  } = params;
  return {
    via: via === "mcp" || via === "cli" ? via : undefined,
    view: views.find(({ id }) => id === view)?.id,
    actor: typeof actor === "string" ? actor.slice(0, 100) : undefined,
    connector:
      typeof connector === "string" ? connector.slice(0, 100) : undefined,
    notActor: typeof notActor === "string" ? notActor.slice(0, 100) : undefined,
    notConnector:
      typeof notConnector === "string" ? notConnector.slice(0, 100) : undefined,
    notVia: notVia === "cli" || notVia === "mcp" ? notVia : undefined,
    filters: filters === "all" ? "all" : undefined,
    q: typeof q === "string" ? q.trim().slice(0, 200) : undefined,
    show: show === "changes" ? show : undefined,
  };
}

export function activityQuery(chosen: Chosen) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(chosen)) {
    if (value && !(key === "view" && value === "all")) query.set(key, value);
  }
  return query;
}

export function activityHref(chosen: Chosen) {
  const search = activityQuery(chosen).toString();
  return search ? `/activity?${search}` : "/activity";
}
