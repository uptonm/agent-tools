import type { BeszelClient } from "../client";
import { countActiveAlerts } from "./alerts";
import { listSystems } from "./systems";

export async function getOverview(client: BeszelClient) {
  const systems = await listSystems(client);
  const counts = {
    total: systems.length,
    up: 0,
    down: 0,
    paused: 0,
    pending: 0,
  };
  for (const { status } of systems) counts[status] += 1;
  return {
    systems: counts,
    activeAlerts: await countActiveAlerts(client),
    hosts: systems.map(({ id, name, status, cpuPct, memoryPct, diskPct }) => ({
      id,
      name,
      status,
      cpuPct,
      memoryPct,
      diskPct,
    })),
  };
}
