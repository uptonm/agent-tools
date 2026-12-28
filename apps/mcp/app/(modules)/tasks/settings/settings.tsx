import type { Overview } from "../../../../queue/overview";
import { queueSettingsView } from "../../../../queue/settings-view";
import { QueueControls, type SettingsPress } from "./controls";
import styles from "./settings.module.css";

export function QueueSettings({
  overview,
  press,
}: {
  overview: Overview;
  press: SettingsPress;
}) {
  return (
    <div className={styles.settings}>
      <QueueControls press={press} {...queueSettingsView(overview)} />
    </div>
  );
}
