import { Icon } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import styles from "./request.module.css";

export function Brief({
  facts,
  evidence,
}: {
  facts: { label: string; value: ReactNode }[];
  evidence?: ReactNode;
}) {
  return (
    <div className={evidence ? styles.reading : undefined}>
      <section aria-label="Decision details">
        <h2 className={styles.sectionLabel}>Decision details</h2>
        <dl className={styles.facts}>
          {facts.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {evidence && <div className={styles.evidence}>{evidence}</div>}
    </div>
  );
}

export function ApprovalOption({
  label,
  effect,
  children,
}: {
  label: string;
  effect: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.option}>
      <div>
        <strong>{label}</strong>
        <p>{effect}</p>
      </div>
      {children}
    </div>
  );
}

export const NextRequest = () => (
  <p className={styles.advance}>
    <Icon name="arrow-right" size={14} />
    After your decision, the next waiting request opens.
  </p>
);
