import type { OwnPart, Service } from "@agent-tools/internal";
import { listConnections } from "../db/connections";
import { listSavedFields } from "../db/key-store";

/**
 * Changes when the owner connects the service again, disconnects it or saves
 * its settings. What was asked for one account must not run on another. A part
 * of Agent Tools itself has nothing to connect, so its version never changes.
 */
export async function connectionVersion(
  userId: string,
  service: Service | OwnPart,
  apiVersion?: number,
): Promise<string> {
  const [connected, saved] = await Promise.all([
    listConnections(userId),
    listSavedFields(userId),
  ]);
  const settings = saved
    .filter((each) => each.service === service)
    .map(({ field, updatedAt }) => `${field} ${updatedAt.toISOString()}`)
    .sort();
  const connections = new Map<string, unknown>(connected);
  return JSON.stringify([
    connections.get(service) ?? null,
    ...settings,
    ...(apiVersion === undefined ? [] : [apiVersion]),
  ]);
}
