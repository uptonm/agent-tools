import { Avatar } from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import { listAgents } from "../../../../db/agents";
import { TitledCard } from "../../../../design/titled-card";
import { Untrusted } from "../../../untrusted";
import { Access, aboutLevel } from "../../agents/access";
import { isIn } from "../../agents/levels";
import styles from "./who-may-use-it.module.css";

/** Every agent that's in, and what it may do with this connector. Nothing without one. */
export async function WhoMayUseIt({
  connector,
  userId,
}: {
  connector: Connector;
  userId: string;
}) {
  const agents = (await listAgents(userId)).filter(isIn);
  if (agents.length === 0) return null;
  return (
    <TitledCard title="Who may use it" flush>
      <div className={styles.rows}>
        {agents.map((agent) => (
          <Access
            key={agent.id}
            agent={agent}
            connector={connector}
            lead={<Avatar name="Agent" bot size={32} />}
            title={
              <span className={styles.who}>
                <Untrusted text={agent.name} />
                <span className="ls-sr">at</span>
                <span className={styles.address}>
                  <Untrusted text={agent.returnsTo} />
                </span>
              </span>
            }
            about={(part) => part && aboutLevel(agent, part)}
          />
        ))}
      </div>
    </TitledCard>
  );
}
