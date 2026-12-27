import { homeBoxConnectors } from "@agent-tools/catalog/home-box";
import { z } from "zod";
import { callOnHomeBox } from "../../../home-box/call";
import type { WorkerPlaces } from "../../../machines/worker-machines";

const systems = z.object({
  systems: z.array(z.object({ id: z.string(), name: z.string() })),
});

const percent = z.number().min(0).max(100);
const point = z.object({
  timestamp: z.iso.datetime({ offset: true, local: true }).nullable(),
  memoryPct: percent,
  cpuPct: percent,
  diskPct: percent,
});
const history = z.object({ points: z.array(point) });
export type Reading = z.output<typeof point>;
export const HISTORY_MINUTES = 30;

/** The owner sees their existing Beszel readings. Match only a shared, unique machine name. */
export async function resourceReadings(
  userId: string,
  machines: readonly WorkerPlaces[],
  minutes = 60,
) {
  const readings = new Map<string, Reading[]>();
  if (!machines.length) return readings;
  const beszel = homeBoxConnectors.find(({ service }) => service === "beszel");
  const listSystemsTool = beszel?.tools.find(
    ({ name }) => name === "beszel_list_systems",
  );
  const getMetricsTool = beszel?.tools.find(
    ({ name }) => name === "beszel_get_metrics",
  );
  if (!beszel || !listSystemsTool || !getMetricsTool) return readings;
  const listed = systems.safeParse(
    await callOnHomeBox(userId, beszel, listSystemsTool, {}).catch(
      () => undefined,
    ),
  );
  if (!listed.success) return readings;

  await Promise.all(
    machines.map(async ({ id, name }) => {
      const matches = listed.data.systems.filter(
        (system) => system.name === name,
      );
      const [system] = matches;
      if (
        matches.length !== 1 ||
        !system ||
        machines.some((other) => other.name === name && other.id !== id)
      )
        return;
      const samples = history.safeParse(
        await callOnHomeBox(userId, beszel, getMetricsTool, {
          system: system.id,
          since: `${minutes}m`,
          max: minutes,
        }).catch(() => undefined),
      );
      if (samples.success) readings.set(id, samples.data.points);
    }),
  );
  return readings;
}
