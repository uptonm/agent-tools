import type { Connector, ToolResult } from "@agent-tools/internal";
import { checkOnHomeBox } from "../home-box/call";
import { attempt } from "../server/attempt";
import { serverConnectors } from "./server-connectors";
import { toolContext } from "./tool-context";

export const findConnector = (service: unknown): Connector | undefined =>
  serverConnectors().find((connector) => connector.service === service);

/** Asks the service whether what this user saved works. Fails if they saved nothing. */
export function checkConnector(
  connector: Connector,
  userId: string,
): Promise<ToolResult> {
  return attempt(() =>
    connector.runsOn === "home-box"
      ? checkOnHomeBox(userId, connector)
      : connector.status(toolContext(userId, connector)),
  );
}
