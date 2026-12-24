import type { ReactNode } from "react";
import styles from "./page-header.module.css";

/** The bar at the top of every page. It stays there while the page scrolls. */
export function PageHeader({
  title,
  children,
}: {
  title: string;
  /** What can be done with the whole page. */
  children?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <h1 className={styles.title}>{title}</h1>
      {children && <div className={styles.actions}>{children}</div>}
    </header>
  );
}
