import { Icon, TextLink } from "@agent-tools/design-kit";
import { ServiceTile } from "../../../services/service-tile";
import { Name } from "../../untrusted";
import styles from "./connected.module.css";
import { pathOf } from "./draft";
import type { Listed } from "./health-strip";
import { HomeMark } from "./home";
import { AgentMarks } from "./marks";
import { Coverage, timeText } from "./signals";

export function WorkingColumns() {
  return (
    <div className={styles.columns} aria-hidden="true">
      <span>Connector</span>
      <span>Who can use it</span>
      <span>Required grants</span>
      <span>Calls today</span>
      <span>Last success</span>
    </div>
  );
}

export function ConnectorRow({ row }: { row: Listed }) {
  const { connector, account, usage, permissions } = row;
  const { service, label, runsOn } = connector;
  return (
    <div data-list-row className={styles.connector}>
      <div className={styles.name}>
        <ServiceTile service={service} size={24} />
        <div data-list-title>
          <TextLink href={pathOf(service)}>{label}</TextLink>
          {runsOn === "home-box" && <HomeMark />}
          {account && (
            <div className={styles.account}>
              <Name text={account} />
            </div>
          )}
        </div>
      </div>
      <div className={styles.agents}>
        {usage.agents.length > 0 ? (
          <AgentMarks agents={usage.agents} />
        ) : (
          "No agents"
        )}
      </div>
      <div className={styles.grants}>
        <span className={styles.grantLabel}>Grants </span>
        {permissions?.grants.length ? (
          <Coverage grants={permissions.grants} />
        ) : (
          "Unchecked"
        )}
      </div>
      <div className={styles.calls} title="Calls today (UTC)">
        {usage.callsToday}
        <span> calls today</span>
      </div>
      <div className={styles.last}>
        <span className={styles.lastLabel}>Last success </span>
        {usage.lastUsedAt ? (
          <time dateTime={usage.lastUsedAt.toISOString()}>
            {timeText(usage.lastUsedAt)}
          </time>
        ) : (
          "—"
        )}
      </div>
      <Icon name="chevron-right" size={13} />
    </div>
  );
}
