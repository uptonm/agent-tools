import { PageHeader as Bar, Breadcrumb } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import styles from "./page-header.module.css";

/** The kit's bar at the top of a page. It stays there while the page scrolls. */
export function PageHeader({
  title,
  parents,
  isRepeated,
  children,
}: {
  title: string;
  /** The pages this one belongs to. Then the page has its title below, too. */
  parents?: { label: string; href: string; icon?: string }[];
  /** Whether the page has its title below without having parents. */
  isRepeated?: boolean;
  /** What can be done with the whole page. */
  children?: ReactNode;
}) {
  return (
    <div className={styles.header}>
      <Bar
        title={title}
        breadcrumb={
          parents ? (
            <Breadcrumb items={[...parents, { label: title }]} />
          ) : (
            isRepeated && (
              <p aria-hidden className="t">
                {title}
              </p>
            )
          )
        }
        actions={children}
      />
    </div>
  );
}
