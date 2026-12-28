import { notFound } from "next/navigation";
import { z } from "zod";
import { loadApi } from "../../../../../../access/api-catalog";
import { requireOwner } from "../../../../../../auth/clerk";
import { connectedConnectors } from "../../../../../../calls/connected";
import {
  appCredential,
  credentialFor,
  notificationsCredential,
} from "../../../../../../calls/github-credentials";
import { offeredConnectors } from "../../../../../../calls/offered";
import { listAgentProfiles } from "../../../../../../db/agent-profiles";
import { findAgentWithName } from "../../../../../../db/agents";
import { livePage } from "../../../../live-page";
import type { Wanted } from "../../../api-tools/model";
import { ApiToolsView } from "../../../api-tools/view";

export const metadata = { title: "API tools" };

async function ApiToolsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; service: string }>;
  searchParams: Promise<Wanted>;
}) {
  const user = await requireOwner();
  const { id, service } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [agent, connectors, profiles] = await Promise.all([
    findAgentWithName(user, id),
    offeredConnectors(user),
    listAgentProfiles(user, id),
  ]);
  const connector = connectors.find((each) => each.service === service);
  if (!agent || agent.isWaiting || !connector) notFound();
  const loaded = await loadApi(connector);
  if (!loaded) notFound();
  const tools =
    service === "github"
      ? await Promise.all([
          connectedConnectors(user),
          notificationsCredential(user),
        ]).then(([connected, personal]) => {
          const app = appCredential(
            connected.some(({ service }) => service === "github"),
          );
          return loaded.tools.map((tool) => ({
            ...tool,
            githubCredential: credentialFor(tool, app, personal),
          }));
        })
      : loaded.tools;
  return (
    <ApiToolsView
      agent={id}
      agentName={agent.name}
      returnsTo={agent.returnsTo}
      profile={profiles.get(id)}
      loaded={{ ...loaded, tools }}
      permissions={agent.permissions}
      wanted={await searchParams}
    />
  );
}

export default livePage("agents", ApiToolsPage);
