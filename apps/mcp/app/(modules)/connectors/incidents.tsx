import { AppIconTile, Button, Card, TextLink } from "@agent-tools/design-kit";
import type { HomeBoxState } from "../../../home-box/state";
import { agoAfter } from "../../../server/time";
import { ServiceTile } from "../../../services/service-tile";
import { count } from "../../../texts/hidden";
import { UntrustedLine } from "../../untrusted";
import { problemOf } from "./check";
import styles from "./connected.module.css";
import { pathOf } from "./draft";
import type { Listed } from "./health-strip";
import { AgentMarks } from "./marks";
import { Coverage, StateBadge } from "./signals";

export function RepairIncident({
  row,
  lastBlocked,
}: {
  row: Listed;
  lastBlocked?: Date | undefined;
}) {
  const { connector, result, missing, permissions, usage, notifications } = row;
  const { service, label } = connector;
  const href = pathOf(service);
  const blocked = new Set(missing.flatMap(({ tools }) => tools));
  const affected = usage.affectedBy(blocked);
  const needsGrant = missing.length > 0;
  return (
    <div
      className={styles.incident}
      data-tone={result.ok && !needsGrant ? "warning" : "danger"}
    >
      <Card>
        <header>
          <ServiceTile service={service} size={32} />
          <div>
            <h2>
              <TextLink href={href}>{label}</TextLink>
            </h2>
            <StateBadge tone={result.ok && !needsGrant ? "warning" : "danger"}>
              {needsGrant
                ? "Needs reauthorization"
                : result.ok
                  ? "Partially available"
                  : problemOf(connector, result)}
            </StateBadge>
          </div>
          {permissions && <Coverage grants={permissions.grants} />}
        </header>
        {needsGrant ? (
          <>
            <div className={styles.missing}>
              <span>Missing permissions</span>
              {missing.map(({ label, level }) => (
                <StateBadge key={label} tone="danger">
                  {label}
                  {level && ` · ${level}`}
                </StateBadge>
              ))}
            </div>
            <div className={styles.impact}>
              <strong>{count(blocked.size, "tool")} blocked</strong>
              <span>{count(affected.length, "agent")} affected</span>
              <AgentMarks agents={affected} />
            </div>
          </>
        ) : !result.ok ? (
          <UntrustedLine text={result.error.message} />
        ) : (
          notifications && <p>{notifications.reason}</p>
        )}
        <footer>
          <Button
            href={
              needsGrant
                ? `${href}#permissions`
                : result.ok && notifications
                  ? `${href}#personal-access-token`
                  : href
            }
            variant={needsGrant ? "primary" : "secondary"}
            size="sm"
          >
            {needsGrant ? "Reauthorize" : "View connector"}
          </Button>
          {lastBlocked && (
            <time dateTime={lastBlocked.toISOString()}>
              Last blocked call · {agoAfter(lastBlocked)}
            </time>
          )}
        </footer>
      </Card>
    </div>
  );
}

export function HomeIncident({
  rows,
  home,
}: {
  rows: readonly Listed[];
  home: HomeBoxState | undefined;
}) {
  const lastSeen = home?.box.lastSeenAt;
  return (
    <div className={styles.incident} data-tone="warning">
      <Card>
        <header>
          <AppIconTile name="Home Connection" icon="home" size={32} />
          <div>
            <h2>
              <TextLink href="/home-connection">Home Connection</TextLink>
            </h2>
            <div className={styles.homeState}>
              <StateBadge tone="warning">
                {home?.isStarting
                  ? "Starting"
                  : home
                    ? "Offline"
                    : "Setup needed"}
              </StateBadge>
              {lastSeen && (
                <time dateTime={lastSeen.toISOString()}>
                  Last seen {agoAfter(lastSeen)}
                </time>
              )}
            </div>
          </div>
        </header>
        <div className={styles.homeWaiting}>
          <strong>{count(rows.length, "connector")} waiting</strong>
          <span
            className={styles.homeMarks}
            role="img"
            aria-label={rows.map(({ connector }) => connector.label).join(", ")}
          >
            {rows.map(({ connector }) => (
              <span key={connector.service} title={connector.label}>
                <ServiceTile service={connector.service} size={19} />
              </span>
            ))}
          </span>
        </div>
        <footer>
          <Button href="/home-connection" size="sm" iconEnd="chevron-right">
            View connection
          </Button>
        </footer>
      </Card>
    </div>
  );
}
