import { connectors } from "@agent-tools/catalog";
import type { Connector, ToolResult } from "@agent-tools/internal";
import { attempt } from "./attempt";
import { neonKeyStore } from "./db/key-store";
import { checkOnHomeBox } from "./home-box/call";

export const findConnector = (service: unknown): Connector | undefined =>
  connectors.find((connector) => connector.service === service);

/** Asks the service whether what this user saved works. Fails if they saved nothing. */
export function checkConnector(
  connector: Connector,
  userId: string,
): Promise<ToolResult> {
  return attempt(() =>
    connector.runsOn === "home-box"
      ? checkOnHomeBox(userId, connector)
      : connector.status({ userId, keys: neonKeyStore }),
  );
}
