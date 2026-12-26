import { Avatar } from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import { listAgents } from "../../../../db/agents";
import { TitledCard } from "../../../../design/titled-card";
import { AgentPlace } from "../../../agent-place";
import { Name } from "../../../untrusted";
import { ConnectorPermissions } from "../../agents/agent-permissions";
import { isIn, itemsFor } from "../../agents/permissions";
import { OnlyFor } from "./about";
import styles from "./who-may-use-it.module.css";

/** Every agent that's in, and what it may do with this connector. Nothing without an agent. */
export async function WhoMayUseIt({
  connector,
  userId,
}: {
  connector: Connector;
  userId: string;
}) {
  if (connector.onlyFor) return <OnlyFor what={connector.onlyFor} />;
  const agents = (await listAgents(userId)).filter(isIn);
  if (agents.length === 0) return null;
  return (
    <TitledCard title="Who may use it" flush>
      <ConnectorPermissions
        items={itemsFor({ connector, isConnected: true })}
        agents={agents.map(({ id, name, returnsTo, permissions }) => ({
          id,
          permissions,
          lead: <Avatar name="Agent" bot size={24} />,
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
