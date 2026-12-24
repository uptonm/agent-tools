import type { Connector } from "@agent-tools/internal";
import { hasServerApp } from "../connect/saved";
import { listSavedFields } from "../db/key-store";
import { serverConnectors } from "./server-connectors";

/**
 * The connectors this user can have. One whose app this server doesn't have is
 * left out, as if it weren't there. Unless it can also be connected by hand, or
 * the user has a key for it from before there was a Connect button: that one
 * keeps working.
 */
export async function offeredConnectors(
  userId: string,
): Promise<readonly Connector[]> {
  const connectors = serverConnectors();
  if (connectors.every(hasServerApp)) return connectors;
  const saved = await listSavedFields(userId);
  const hasOldKey = ({ service, connection }: Connector) =>
    connection?.oldFields?.every((name) =>
      saved.some((each) => each.service === service && each.field === name),
    ) ?? false;
  return connectors.filter((each) => hasServerApp(each) || hasOldKey(each));
}
