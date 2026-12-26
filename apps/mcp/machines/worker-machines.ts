import { t3Code } from "@agent-tools/t3-code";
import { t3CodeMachines } from "@agent-tools/t3-code/workers";
import { toolContext } from "../calls/tool-context";
import type { CordonTarget } from "../db/cordons";

/** Worker destinations also appear on Machines when nobody has signed in via the CLI. */
export const workerMachines = (userId: string) =>
  t3CodeMachines(toolContext(userId, t3Code)).catch(() => []);

/** A saved destination stays selectable when it is disconnected or offline. */
export function knownDestinations(
  workers: readonly { id: string; name: string }[],
  cordons: readonly CordonTarget[],
) {
  const byId = new Map(
    cordons.flatMap(({ environment, name }) =>
      environment === null ? [] : [[environment, name] as const],
    ),
  );
  for (const { id, name } of workers) byId.set(id, name);
  return [...byId].map(([id, name]) => ({ id, name }));
}
