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
