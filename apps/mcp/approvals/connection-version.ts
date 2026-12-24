import type { Service } from "@agent-tools/internal";
import { listConnections } from "../db/connections";
import { listSavedFields } from "../db/key-store";

/**
 * Changes when the owner connects the service again, disconnects it or saves
 * its settings. What was asked for one account must not run on another.
 */
export async function connectionVersion(
  userId: string,
  service: Service,
): Promise<string> {
  const [connected, saved] = await Promise.all([
    listConnections(userId),
    listSavedFields(userId),
  ]);
  const settings = saved
    .filter((each) => each.service === service)
    .map(({ field, updatedAt }) => `${field} ${updatedAt.toISOString()}`)
    .sort();
  return JSON.stringify([connected.get(service) ?? null, ...settings]);
}
