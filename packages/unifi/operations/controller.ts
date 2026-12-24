import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";
import { firstText } from "../record";

const round = (value: number) => Math.round(value * 10) / 10;

function firstOf<Item>(items: readonly Item[], what: string): Item {
  const [item] = items;
  if (item) return item;
  throw new ToolError("upstream", `The controller sent no ${what}.`);
}

export async function getSite(client: UnifiClient) {
  const sites = await client.sites();
  const site = sites.find(({ name }) => name === client.site);
  if (site) return site;
  throw new ToolError(
    "not_found",
    `The controller has no site "${client.site}". Change it on the Connectors page.`,
  );
}

export const getSiteHealth = async (client: UnifiClient) => ({
  subsystems: await client.list("stat/health"),
});

export async function getController(client: UnifiClient) {
  const info = firstOf(await client.list("stat/sysinfo"), "details");
  return {
    host: firstText(info, "name", "hostname"),
    model: info.ubnt_device_type ?? null,
    version: info.version ?? null,
    build: info.build ?? null,
    updateAvailable: info.update_available ?? null,
    dataRetentionDays: info.data_retention_days ?? null,
    timezone: info.timezone ?? null,
    uptimeDays:
      typeof info.uptime === "number" ? round(info.uptime / 86_400) : null,
  };
}

const count = z.number().nullish();

const healthSchema = z.object({
  wifi_score: z
    .object({
      client_score_avg: count,
      clients: count,
      clients_with_poor_score: count,
    })
    .nullish(),
  average_wifi_utilization: z.object({ total: count }).nullish(),
  devices_status: z
    .record(
      z.string(),
      z.object({ adopted: count, connected: count, disconnected: count }),
    )
    .nullish(),
});

function parseHealth(records: unknown) {
  const parsed = z.array(healthSchema).safeParse(records);
  if (parsed.success) return parsed.data;
  throw new ToolError("upstream", "UniFi sent an unexpected health report.", {
    cause: parsed.error,
  });
}

/** One look at the whole network: Wi-Fi score, usage and which devices are up. */
export async function getHealth(client: UnifiClient) {
  const health = firstOf(
    parseHealth(await client.list("stat/widget/health")),
    "health",
  );
  const devices = Object.entries(health.devices_status ?? {}).filter(
    ([, { adopted }]) => adopted,
  );
  const total = (field: "connected" | "disconnected") =>
    devices.reduce((sum, [, status]) => sum + (status[field] ?? 0), 0);
  const utilization = health.average_wifi_utilization?.total;
  return {
    wifiScore: health.wifi_score?.client_score_avg ?? null,
    clients: health.wifi_score?.clients ?? null,
    clientsWithPoorScore: health.wifi_score?.clients_with_poor_score ?? null,
    averageWifiUtilizationPercent:
      typeof utilization === "number" ? round(utilization) : null,
    devicesConnected: total("connected"),
    devicesDisconnected: total("disconnected"),
    connectedByType: Object.fromEntries(
      devices.map(([type, { connected, adopted }]) => [
        type,
        `${connected ?? 0}/${adopted}`,
      ]),
    ),
  };
}

/** Whether the key works, on both of the controller's APIs. */
export async function checkStatus(client: UnifiClient) {
  const site = await getSite(client);
  const [{ applicationVersion }, connected] = await Promise.all([
    client.official.info(),
    // Nice to know, but the key works without it.
    client.official.count("clients").catch(() => undefined),
  ]);
  return {
    site: firstText(site, "desc", "name"),
    connectedDevices: connected === undefined ? null : String(connected),
    networkVersion: applicationVersion,
  };
}
