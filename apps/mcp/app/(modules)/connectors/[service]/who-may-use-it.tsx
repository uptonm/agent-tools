import type { Connector } from "@agent-tools/internal";
import { notificationsCredential } from "../../../../calls/github-credentials";
import { listAgents } from "../../../../db/agents";
import { TitledCard } from "../../../../design/titled-card";
import { AgentIcon } from "../../../../design/worker-provider";
import { count } from "../../../../texts/hidden";
import { AgentPlace } from "../../../agent-place";
import { Name } from "../../../untrusted";
import { ConnectorPermissions } from "../../agents/agent-permissions";
import { connectorPermissionItems, isIn } from "../../agents/permissions";
import styles from "./who-may-use-it.module.css";

/** Every agent that's in, and what it may do with this connector. Nothing without an agent. */
export async function WhoMayUseIt({
  connector,
  userId,
  open,
}: {
  connector: Connector;
  userId: string;
  open?: string;
}) {
  const agents = (await listAgents(userId)).filter(isIn);
  if (agents.length === 0) return null;
  return (
    <TitledCard
      title="Who may use it"
      flush
      actions={<span className="ls-help">{count(agents.length, "agent")}</span>}
    >
      <ConnectorPermissions
        open={open}
        items={
          await connectorPermissionItems({
            connector,
            isConnected: true,
            notifications:
              connector.service === "github"
                ? await notificationsCredential(userId)
                : undefined,
          })
        }
        agents={agents.map(({ id, name, returnsTo, permissions }) => ({
          id,
          permissions,
          lead: (
            <span aria-hidden="true" className={styles.icon}>
              <AgentIcon origin={returnsTo} />
            </span>
          ),
          title: (
            <span className={styles.who}>
              <Name text={name} />
              <AgentPlace text={returnsTo} isAfterName />
            </span>
          ),
        }))}
      />
    </TitledCard>
  );
}
