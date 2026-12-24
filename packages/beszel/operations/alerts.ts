import { describeChanges, type Plan, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { type BeszelClient, quote } from "../client";
import { optionalDate, optionalNumber, optionalText } from "./fields";
import { findSystem } from "./systems";

const TRIGGERED = "triggered=true";

const alertSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    system: z.string().min(1),
    triggered: z.boolean().catch(false),
    value: optionalNumber,
    min: optionalNumber,
    updated: optionalDate,
    expand: z
      .object({ system: z.object({ name: optionalText }) })
      .nullable()
      .catch(null),
  })
  .transform((alert) => ({
    id: alert.id,
    type: alert.name,
    systemId: alert.system,
    systemName: alert.expand?.system.name ?? null,
    triggered: alert.triggered,
    threshold: alert.value,
    minMinutes: alert.min,
    updatedAt: alert.updated,
  }));

type Alert = z.output<typeof alertSchema>;

export interface AlertFilter {
  readonly system?: string;
  readonly active: boolean;
  readonly limit: number;
}

export async function listAlerts(
  client: BeszelClient,
  { system, active, limit }: AlertFilter,
) {
  const filters: string[] = [];
  if (system !== undefined) {
    const { id } = await findSystem(client, system);
    filters.push(`system=${quote(id)}`);
  }
  if (active) filters.push(TRIGGERED);
  return client.list("alerts", alertSchema, {
    limit,
    filter: filters.join(" && ") || undefined,
    sort: "-updated",
    expand: "system",
  });
}

export function countActiveAlerts(client: BeszelClient): Promise<number> {
  return client.count("alerts", TRIGGERED);
}

/**
 * What an alert can watch, and how its threshold reads. These are the ones that
 * every hub since 0.18 has. The hub saves any name, also one that never fires.
 */
const UNITS = {
  CPU: "%",
  Memory: "%",
  Disk: "%",
  GPU: "%",
  Battery: "%",
  Temperature: " °C",
  Bandwidth: " MB/s",
  LoadAvg1: "",
  LoadAvg5: "",
  LoadAvg15: "",
} as const;
export const ALERT_TYPES = [
  "Status",
  ...(Object.keys(UNITS) as (keyof typeof UNITS)[]),
] as const;
type AlertType = (typeof ALERT_TYPES)[number];

const PATH = "/api/beszel/user-alerts";

const describe = (
  type: string,
  threshold: number | null,
  minutes: number | null,
) => {
  const time = minutes ? ` for ${minutes} min` : "";
  if (type === "Status") return `when it's down${time}`;
  const unit = type in UNITS ? UNITS[type as keyof typeof UNITS] : "";
  const side = type === "Battery" ? "below" : "above";
  return `when ${type} is ${side} ${threshold ?? "?"}${unit}${time}`;
};

const describeAlert = (alert: Alert) =>
  `The alert on ${alert.systemName ?? alert.systemId} ${describe(alert.type, alert.threshold, alert.minMinutes)}`;

async function findAlert(client: BeszelClient, id: string): Promise<Alert> {
  const [alert] = await client.list("alerts", alertSchema, {
    limit: 1,
    filter: `id=${quote(id)}`,
    expand: "system",
  });
  if (alert) return alert;
  throw new ToolError(
    "not_found",
    `No alert has the id "${id}". beszel_list_alerts has them.`,
  );
}

/** Only `Status` has nothing to compare with. */
function checkThreshold(type: string, threshold: number | undefined) {
  if (type === "Status" && threshold !== undefined) {
    throw new ToolError(
      "invalid_input",
      "A Status alert has no threshold. It fires when the system is down.",
    );
  }
}

export async function planNewAlert(
  client: BeszelClient,
  input: {
    system: string;
    type: AlertType;
    threshold?: number;
    minutes: number;
  },
): Promise<Plan> {
  const { type, threshold, minutes } = input;
  checkThreshold(type, threshold);
  if (type !== "Status" && threshold === undefined) {
    throw new ToolError("invalid_input", `Send a threshold for ${type}.`);
  }
  const { id, name } = await findSystem(client, input.system);
  const [existing] = await client.list("alerts", alertSchema, {
    limit: 1,
    filter: `system=${quote(id)} && name=${quote(type)}`,
    expand: "system",
  });
  if (existing) {
    throw new ToolError(
      "invalid_input",
      `${describeAlert(existing)} is there already, and a system has one of each type. Change it with beszel_update_alert: ${existing.id}.`,
    );
  }
  return {
    description: `Would send you a notification about ${name} ${describe(type, threshold ?? null, minutes)}.`,
    async apply() {
      const value = threshold ?? 0;
      const body = { name: type, value, min: minutes, systems: [id] };
      await client.send("POST", PATH, { ...body, overwrite: false });
      return { system: name, type, threshold: value, minMinutes: minutes };
    },
  };
}

export async function planAlertChange(
  client: BeszelClient,
  input: { alert: string; threshold?: number; minutes?: number },
): Promise<Plan> {
  const alert = await findAlert(client, input.alert);
  checkThreshold(alert.type, input.threshold);
  const threshold = input.threshold ?? alert.threshold ?? 0;
  const minutes = input.minutes ?? alert.minMinutes ?? 0;
  return {
    description: [
      `${describeAlert(alert)}.`,
      ...describeChanges([
        {
          name: "Threshold",
          before: alert.threshold,
          after: input.threshold,
        },
        { name: "Minutes", before: alert.minMinutes, after: input.minutes },
      ]),
    ].join("\n"),
    async apply() {
      await client.send("POST", PATH, {
        name: alert.type,
        value: threshold,
        min: minutes,
        systems: [alert.systemId],
        overwrite: true,
      });
      return { alert: { ...alert, threshold, minMinutes: minutes } };
    },
  };
}

export async function planAlertDeletion(
  client: BeszelClient,
  input: { alert: string },
): Promise<Plan> {
  const alert = await findAlert(client, input.alert);
  return {
    description: `${describeAlert(alert)} would be gone. Nothing warns you about that any more.`,
    async apply() {
      const body = { name: alert.type, systems: [alert.systemId] };
      await client.send("DELETE", PATH, body);
      return { deleted: alert };
    },
  };
}

const pastAlertSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    system: z.string().min(1),
    value: optionalNumber,
    created: optionalDate,
    resolved: optionalDate,
    expand: z
      .object({ system: z.object({ name: optionalText }) })
      .nullable()
      .catch(null),
  })
  .transform((past) => ({
    type: past.name,
    systemId: past.system,
    systemName: past.expand?.system.name ?? null,
    value: past.value,
    firedAt: past.created,
    /** Null while it's still going on. */
    resolvedAt: past.resolved,
  }));

export async function listAlertHistory(
  client: BeszelClient,
  { system, limit }: { system?: string; limit: number },
) {
  const found = system && (await findSystem(client, system));
  return client.list("alerts_history", pastAlertSchema, {
    limit,
    filter: found ? `system=${quote(found.id)}` : undefined,
    sort: "-created",
    expand: "system",
  });
}
