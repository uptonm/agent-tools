import type { ConnectorStatus } from "@agent-tools/internal";
import { signedInAt } from "../../../auth/caller";
import { checkConnector } from "../../../calls/check-connector";
import { offeredConnectors } from "../../../calls/offered";

export async function GET(request: Request): Promise<Response> {
  const caller = await signedInAt("GET /api/connectors", request);
  if (caller instanceof Response) return caller;

  const offered = await offeredConnectors(caller.userId);
  const statuses = await Promise.all(
    offered.map(
      async (connector): Promise<ConnectorStatus> => ({
        service: connector.service,
        status: await checkConnector(connector, caller.userId),
      }),
    ),
  );
  return Response.json({ connectors: statuses });
}
