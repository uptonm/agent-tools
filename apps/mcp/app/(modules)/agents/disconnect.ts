import { disconnectAgent, signOutUnnamed } from "../../../db/agents";
import type { OneRequest } from "../../../db/suggestions";
import { withdrawEmpty } from "../../../suggestions/withdraw";

/**
 * What follows every disconnect, once it's saved: the requests to the owner
 * that have nothing left in them go out of Approvals. For the one place that
 * disconnects inside a step of its own, which is an Allow that replaces an
 * agent. Everything else uses `disconnect`.
 */
export const afterDisconnect = (emptied: readonly OneRequest[]) =>
  withdrawEmpty(emptied);

/**
 * Disconnects an agent for its owner. Every button that does it goes through
 * here, so that each of them leaves the same behind. Nothing else calls
 * `disconnectAgent`.
 */
export async function disconnect(
  userId: string,
  agentId: string,
): Promise<void> {
  await afterDisconnect(await disconnectAgent(userId, agentId));
}

/**
 * Ends one sign-in that counts as "Unnamed", by the sign-in of the owner's
 * that it was. The last one on a machine takes that machine's Unnamed with
 * it, which leaves the same behind as any disconnect.
 */
export async function endUnnamed(
  userId: string,
  machineId: string,
): Promise<void> {
  await afterDisconnect(await signOutUnnamed(userId, machineId));
}
