import type { ConnectorStatus } from "@agent-tools/internal";
import { resolveMachine } from "../../../auth/caller";
import { checkConnector } from "../../../check-connector";
import { offeredConnectors } from "../../../offered";

export async function GET(request: Request): Promise<Response> {
  const caller = await resolveMachine(request);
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
