import type { ReactNode } from "react";
import styles from "./card.module.css";

/** One subject of a page. */
export function Card({
  title,
  actions,
  isList,
  children,
}: {
  title?: string;
  /** What can be done with all of it. */
  actions?: ReactNode;
  /** Whether it only holds rows, which have room around them already. */
  isList?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={styles.card}>
      {title && (
        <div className={styles.head}>
          <h2>{title}</h2>
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
      )}
      <div className={isList ? `${styles.body} ${styles.flush}` : styles.body}>
        {children}
      </div>
    </section>
  );
}

/** The last part of a card, with the button that sends its form. */
export function CardFoot({ children }: { children: ReactNode }) {
  return <div className={styles.foot}>{children}</div>;
}
