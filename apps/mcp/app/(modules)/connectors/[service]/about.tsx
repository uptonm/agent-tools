import { Icon } from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import { TitledCard } from "../../../../design/titled-card";
import styles from "./about.module.css";

/** What connecting it is good for. */
export function Abilities({ connector }: { connector: Connector }) {
  const { look, change } = connector.abilities;
  return (
    <TitledCard title="What agents can do">
      {connector.permissionNote && (
        <p className={styles.how}>{connector.permissionNote}</p>
      )}
      <div className={styles.abilities}>
        <Group icon="eye" title="Reads" lines={look} />
        <Group icon="edit" title="Writes" lines={change} />
      </div>
    </TitledCard>
  );
}

function Group({
  icon,
  title,
  lines,
}: {
  icon: string;
  title: string;
  lines: readonly string[];
}) {
  return (
    <div>
      <h3>
        <Icon name={icon} size={14} />
        {title}
      </h3>
      {lines.length > 0 ? (
        <ul>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : (
        <p>Nothing</p>
      )}
    </div>
  );
}

/** For services with a page of their own for it. */
export function HowItConnects({
  connector: { label, connection },
}: {
  connector: Connector;
}) {
  const what =
    connection?.kind === "installed"
      ? "choose what Agent Tools may reach"
      : "sign in";
  return (
    <TitledCard title="How it connects">
      <p className={styles.how}>
        {`You ${what} on ${label}'s own page, so your password never comes here. You can disconnect at any time.`}
      </p>
    </TitledCard>
  );
}
