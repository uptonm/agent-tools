import { connectors } from "@agent-tools/catalog";
import type { ConnectorStatus } from "@agent-tools/internal";
import { resolveMachine, signedOut } from "../../../auth/caller";
import { checkConnector } from "../../../check-connector";

export async function GET(request: Request): Promise<Response> {
  const caller = await resolveMachine(request);
  if (!caller) return signedOut();

  const statuses = await Promise.all(
    connectors.map(
      async (connector): Promise<ConnectorStatus> => ({
        service: connector.service,
        status: await checkConnector(connector, caller.userId),
      }),
    ),
  );
  return Response.json({ connectors: statuses });
}
