import { PageHeader as Bar } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import styles from "./page.module.css";

/** What a page has below its header, as wide as the kit wants it. */
export function Page({
  isWide,
  children,
}: {
  /** For a table or a grid, which can use the room. Text can't. */
  isWide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`ls-page ${styles.page} ${isWide ? "wide" : ""}`}>
      {children}
    </div>
  );
}

/** A second workspace on wide screens. The page chooses when to show it inline. */
export function SidePanel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <aside aria-label={title} className={styles.sidePanel}>
      <div className={styles.panelHeading}>
        <Bar breadcrumb={<h2 className="t">{title}</h2>} />
      </div>
      <div className={styles.panelBody}>{children}</div>
    </aside>
  );
}

/**
 * A page with a column of facts beside it. On a phone, that comes right after
 * `top`, where the kit's own columns would leave it for the end.
 */
export function PageWithRail({
  top,
  rail,
  children,
}: {
  /** The page's title, and what's urgent. All of the page when the facts can wait. */
  top: ReactNode;
  rail: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={styles.columns}>
      <div className={`ls-page ${styles.page} ${styles.top}`}>{top}</div>
      <aside className={styles.rail}>{rail}</aside>
      {children && (
        <div className={`ls-page ${styles.page} ${styles.rest}`}>
          {children}
        </div>
      )}
    </div>
  );
}

/** The name of a page's subject, large. The kit has it as classes, not as a component. */
export function PageTitle({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  /** How it's doing. */
  children?: ReactNode;
}) {
  return (
    <div className={styles.title}>
      <h1 className="ls-h1">{title}</h1>
      {lead && <p className="ls-lead">{lead}</p>}
      {children}
    </div>
  );
}

/** Cards, and what else follows each other, evenly apart. */
export function Stack({ children }: { children: ReactNode }) {
  return <div className={styles.stack}>{children}</div>;
}

/** The one main action of a page. A phone keeps it at the bottom, in a thumb's reach. */
export function MainAction({ children }: { children: ReactNode }) {
  return (
    <div className={styles.action} data-action-bar="fixed">
      {children}
    </div>
  );
}
