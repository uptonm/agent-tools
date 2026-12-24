import type { Connector } from "@agent-tools/internal";
import { listConnections } from "../db/connections";
import { homeBoxAddress } from "../db/home-box";
import { listSavedFields } from "../db/key-store";
import { offeredConnectors } from "./offered";

/** The connectors that this user set up. Whether each one works right now is another matter. */
export async function connectedConnectors(
  userId: string,
): Promise<readonly Connector[]> {
  const [offered, connections, saved, homeBox] = await Promise.all([
    offeredConnectors(userId),
    listConnections(userId),
    listSavedFields(userId),
    homeBoxAddress(userId),
  ]);
  return offered.filter(({ service, fields, connection, runsOn }) => {
    const hasAll = (names: readonly string[]) =>
      names.every((name) =>
        saved.some((each) => each.service === service && each.field === name),
      );
    const required = Object.keys(fields).filter((key) => fields[key]?.required);
    if (runsOn === "home-box" && !homeBox) return false;
    if (!hasAll(required)) return false;
    if (!connection || connections.has(service)) return true;
    // A key from before there was a Connect button still works.
    if (connection.oldFields && hasAll(connection.oldFields)) return true;
    return (
      connection.kind === "password" &&
      connection.without !== undefined &&
      hasAll(connection.without.fields)
    );
  });
}
