import { Badge } from "@agent-tools/design-kit";
import type { TaskLabelChips } from "../queue/labels";
import styles from "./task-labels.module.css";

export function TaskLabels({
  labels,
  kind,
  showUnlabeled = true,
}: {
  labels: TaskLabelChips;
  kind?: "Task" | "Idea";
  showUnlabeled?: boolean;
}) {
  const { difficulty, risk, builderPool, raisedByScan, unlabeled } = labels;
  return (
    <span className={styles.labels}>
      {kind && <Badge>{kind}</Badge>}
      <Badge>{difficulty}</Badge>
      <Badge tone={risk === "Sensitive" ? "warning" : "neutral"}>{risk}</Badge>
      {showUnlabeled && unlabeled && <Badge>Unlabeled</Badge>}
      {raisedByScan && <Badge tone="warning">Raised by scan</Badge>}
      {builderPool !== difficulty && <Badge>Builds as {builderPool}</Badge>}
    </span>
  );
}
