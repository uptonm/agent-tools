import type { ConnectorStatus } from "@agent-tools/internal";
import { signedInAt } from "../../../auth/caller";
import { checkConnector } from "../../../calls/check-connector";
import {
  appCredential,
  notificationsCredential,
} from "../../../calls/github-credentials";
import { offeredConnectors } from "../../../calls/offered";

export async function GET(request: Request): Promise<Response> {
  const caller = await signedInAt("GET /api/connectors", request);
  if (caller instanceof Response) return caller;

  const offered = await offeredConnectors(caller.userId);
  const statuses = await Promise.all(
    offered.map(async (connector): Promise<ConnectorStatus> => {
      const status = await checkConnector(connector, caller.userId);
      if (connector.service !== "github")
        return { service: connector.service, status };
      const personal = await notificationsCredential(caller.userId);
      return {
        service: connector.service,
        status,
        ...(status.ok &&
          personal.state === "blocked" && { availability: "partial" }),
        githubCredentials: [appCredential(status.ok, status.ok), personal],
      };
    }),
  );
  return Response.json({ connectors: statuses });
}
