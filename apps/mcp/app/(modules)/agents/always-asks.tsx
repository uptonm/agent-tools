import { DescriptionList, Icon } from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import { titleOf } from "../../../services/words";
import styles from "./always-asks.module.css";

/** What no level covers: in short, and every tool by name. */
export function AlwaysAsks({
  connectors,
}: {
  connectors: readonly Connector[];
}) {
  const items = connectors.flatMap(({ service, label, tools }) => {
    const asking = tools.filter(({ alwaysAsks }) => alwaysAsks);
    const names = asking.map(({ name }) => titleOf(service, name));
    return names.length > 0 ? [{ label, names }] : [];
  });
  return (
    <div className={styles.note}>
      <Icon name="shield" size={16} />
      <div>
        <p className={styles.title}>
          Some things ask you every time, even on Allow
        </p>
        <p>
          Sending, deleting, sharing, unlocking, putting something live, and
          changing who gets in. Also private looks: a camera's picture, logs,
          and who visited or signed in.
        </p>
        <details>
          <summary>
            See all {items.flatMap(({ names }) => names).length}
          </summary>
          <DescriptionList
            items={items.map(({ label, names }) => ({
              label,
              value: names.join(", "),
            }))}
          />
        </details>
      </div>
    </div>
  );
}
