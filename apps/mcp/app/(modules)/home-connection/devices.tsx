import { Badge, ListRow } from "@agent-tools/design-kit";
import { TitledCard } from "../../../design/titled-card";
import type { Device } from "../../../home-box/devices";
import { ServiceTile } from "../../../services/service-tile";
import { pathOf } from "../connectors/draft";
import styles from "./overview.module.css";

export function LocalConnectors({
  devices,
  online,
}: {
  devices: Device[];
  online: boolean;
}) {
  const answering = devices.filter((device) => device.answering).length;
  return (
    <TitledCard
      title="Local connectors"
      actions={
        online &&
        devices.length > 0 && (
          <span className={styles.tally}>
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
              <circle cx="10" cy="10" r="8" />
              <circle
                cx="10"
                cy="10"
                r="8"
                pathLength="100"
                strokeDasharray={`${(100 * answering) / devices.length} 100`}
                transform="rotate(-90 10 10)"
              />
            </svg>
            {answering} of {devices.length} answering
          </span>
        )
      }
      flush
    >
      {devices.length === 0 && (
        <p className={styles.empty}>No local connectors connected.</p>
      )}
      {devices.map(({ connector, answering, unreachable, response }) => (
        <div
          key={connector.service}
          className={!answering && !unreachable ? styles.silent : undefined}
        >
          <ListRow
            href={pathOf(connector.service)}
            lead={<ServiceTile service={connector.service} size={24} />}
            title={connector.label}
            trail={
              <>
                <Badge
                  tone={
                    unreachable ? "danger" : answering ? "success" : "warning"
                  }
                >
                  {unreachable
                    ? "Unreachable"
                    : answering
                      ? "Answering"
                      : "Not answering"}
                </Badge>
                {response !== null && (
                  <span className={styles.rowResponse}>{response} ms</span>
                )}
              </>
            }
          />
        </div>
      ))}
    </TitledCard>
  );
}
