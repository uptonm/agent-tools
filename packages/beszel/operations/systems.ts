import { z } from "zod";
import { type BeszelClient, quote } from "../client";
import {
  loadAverage,
  optionalDate,
  optionalNumber,
  optionalText,
} from "./fields";
import { findExact } from "./find";
import { systemStatsSchema } from "./system-stats";

const LIMIT = 500;

export const SYSTEM_STATUSES = ["up", "down", "paused", "pending"] as const;
export type SystemStatus = (typeof SYSTEM_STATUSES)[number];

/** Empty until the system's agent first reports. After that, these three are always there. */
const infoSchema = z.union([
  z.object({
    cpu: z.number(),
    mp: z.number(),
    dp: z.number(),
    v: optionalText,
    u: optionalNumber,
    la: loadAverage,
  }),
  z.strictObject({}),
  z.null(),
]);

const systemSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    status: z.enum(SYSTEM_STATUSES),
    host: z.string().min(1),
    port: optionalText,
    info: infoSchema,
    updated: optionalDate,
  })
  .transform(({ info, updated, ...system }) => {
    const reported = info && "cpu" in info ? info : null;
    return {
      ...system,
      agentVersion: reported?.v ?? null,
      uptimeSeconds: reported?.u ?? null,
      cpuPct: reported?.cpu ?? null,
      memoryPct: reported?.mp ?? null,
      diskPct: reported?.dp ?? null,
      loadAvg: reported?.la ?? null,
      updatedAt: updated,
    };
  });

export type System = z.output<typeof systemSchema>;

export function listSystems(client: BeszelClient, status?: SystemStatus) {
  return client.list("systems", systemSchema, {
    limit: LIMIT,
    sort: "name",
    filter: status && `status=${quote(status)}`,
  });
}

export async function findSystem(
  client: BeszelClient,
  ref: string,
): Promise<System> {
  return findExact("system", await listSystems(client), ref);
}

/** One system with its latest one-minute sample. */
export async function getSystem(client: BeszelClient, ref: string) {
  const system = await findSystem(client, ref);
  const [latest] = await client.list("system_stats", systemStatsSchema, {
    limit: 1,
    filter: `system=${quote(system.id)} && type="1m"`,
    sort: "-created",
  });
  return { ...system, stats: latest ?? null };
}
