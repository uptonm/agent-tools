import type { Connector } from "@agent-tools/internal";
import { connectedConnectors } from "../../../calls/connected";
import { offeredConnectors } from "../../../calls/offered";
import { listSavedFields } from "../../../db/key-store";

/** A connector, and how far this user is with it. */
export interface Entry {
  connector: Connector;
  isConnected: boolean;
  /** Whether something is saved. One that works without only counts when it answers, such as Sonos. */
  hasSaved: boolean;
}

/** Every connector that this user can have. */
export async function listEntries(userId: string): Promise<Entry[]> {
  const [offered, connected, saved] = await Promise.all([
    offeredConnectors(userId),
    connectedConnectors(userId),
    listSavedFields(userId),
  ]);
  return offered.map((connector) => ({
    connector,
    isConnected: connected.some(({ service }) => service === connector.service),
    hasSaved:
      connector.connection !== undefined ||
      saved.some(({ service }) => service === connector.service),
  }));
}
