import { Badge, Icon, ListRow } from "@agent-tools/design-kit";
import { TitledCard } from "../../../design/titled-card";
import { ServiceTile } from "../../../services/service-tile";
import { check } from "../connectors/check";
import { pathOf } from "../connectors/draft";
import type { Entry } from "../connectors/entries";
import styles from "./overview.module.css";

export async function readDevices(
  userId: string,
  entries: Entry[],
  online: boolean,
) {
  const local = entries.filter(
    ({ connector, isConnected }) =>
      isConnected && connector.runsOn === "home-box",
  );
  const devices = await Promise.all(
    local.map(async ({ connector, hasSaved }) => {
      const start = performance.now();
      const result = online ? await check(connector, userId) : null;
      const answering = result?.ok === true;
      return {
        connector,
        hasSaved,
        answering,
        unreachable:
          !online || (!result?.ok && result?.error.code === "home_box_offline"),
        response: answering ? Math.round(performance.now() - start) : null,
      };
    }),
  );
  // Connectors that work without settings only count when they answer.
  return devices.filter(({ hasSaved, answering }) => hasSaved || answering);
}

export type Device = Awaited<ReturnType<typeof readDevices>>[number];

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
                <span className={styles.open}>Open</span>
                <Icon name="chevron-right" size={12} color="text-muted" />
              </>
            }
          />
        </div>
      ))}
    </TitledCard>
  );
}
