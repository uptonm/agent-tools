import { ListRow } from "@agent-tools/design-kit";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { canFind } from "../../../home-box/find";
import { ServiceTile } from "../../../services/service-tile";
import { search } from "../connectors/actions";
import type { Entry } from "../connectors/entries";
import styles from "./overview.module.css";

/** What the box can look for and isn't connected yet. What it finds is on the connector's page. */
export function FindList({ entries }: { entries: Entry[] }) {
  const missing = entries.filter(
    ({ connector, isConnected }) => !isConnected && canFind(connector),
  );
  if (missing.length === 0) return null;
  return (
    <TitledCard
      title="Find on your network"
      actions={<span className={styles.muted}>Up to 10 seconds</span>}
      flush
    >
      {missing.map(({ connector: { service, label } }) => (
        <ListRow
          key={service}
          lead={<ServiceTile service={service} size={24} />}
          title={label}
          trail={<span className={styles.muted}>Not connected</span>}
          actions={
            <form action={search}>
              <input type="hidden" name="service" value={service} />
              <SubmitButton size="sm" working="Looking…">
                Find
                <span className="ls-sr">{` ${label} on my network`}</span>
              </SubmitButton>
            </form>
          }
        />
      ))}
    </TitledCard>
  );
}
