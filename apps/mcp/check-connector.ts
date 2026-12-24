import type { Connector, ToolResult } from "@agent-tools/internal";
import { attempt } from "./attempt";
import { neonKeyStore } from "./db/key-store";

/** Asks the service whether what this user saved works. Fails if they saved nothing. */
export function checkConnector(
  connector: Connector,
  userId: string,
): Promise<ToolResult> {
  return attempt(() => connector.status({ userId, keys: neonKeyStore }));
}
