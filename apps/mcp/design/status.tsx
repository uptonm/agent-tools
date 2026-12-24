import type { ReactNode } from "react";
import styles from "./status.module.css";

export type Tone = "good" | "warning" | "bad" | "idle" | "empty";

/** How something is doing: a dot, and always a word for those who can't tell its color. */
export function Status({
  tone,
  className,
  children,
}: {
  tone: Tone;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <span
      className={[styles.status, styles[tone], className]
        .filter(Boolean)
        .join(" ")}
    >
      <span className={styles.dot} />
      <span className={styles.text}>{children}</span>
    </span>
  );
}
