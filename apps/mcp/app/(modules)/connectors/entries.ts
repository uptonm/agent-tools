import type { Connector, GitHubCredential } from "@agent-tools/internal";
import { connectedConnectors } from "../../../calls/connected";
import { notificationsCredential } from "../../../calls/github-credentials";
import { offeredConnectors } from "../../../calls/offered";
import { listSavedFields } from "../../../db/key-store";

/** A connector, and how far this user is with it. */
export interface Entry {
  connector: Connector;
  isConnected: boolean;
  notifications?: GitHubCredential | undefined;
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
  const notifications = offered.some(({ service }) => service === "github")
    ? await notificationsCredential(userId)
    : undefined;
  return offered.map((connector) => ({
    ...(connector.service === "github" && { notifications }),
    connector,
    isConnected: connected.some(({ service }) => service === connector.service),
    hasSaved:
      connector.connection !== undefined ||
      saved.some(({ service }) => service === connector.service),
  }));
}
