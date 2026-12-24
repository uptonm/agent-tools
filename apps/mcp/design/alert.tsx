import type { ReactNode } from "react";
import styles from "./alert.module.css";
import { Icon } from "./icon";

const ICONS = {
  neutral: "info",
  good: "success",
  warning: "alert",
  bad: "error",
} as const;

/** Something to know before the rest of the page. Screen readers say it at once, and break off for a bad one. */
export function Alert({
  tone = "neutral",
  title,
  actions,
  children,
}: {
  tone?: keyof typeof ICONS;
  title?: ReactNode;
  /** What to do about it. */
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={
        tone === "neutral" ? styles.alert : `${styles.alert} ${styles[tone]}`
      }
    >
      <Icon name={ICONS[tone]} />
      <div className={styles.body}>
        {title && <p className={styles.title}>{title}</p>}
        {children}
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </div>
  );
}
