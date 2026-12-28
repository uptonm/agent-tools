import { PageHeader as Bar, Breadcrumb } from "@agent-tools/design-kit";
import type { ComponentProps, ReactNode } from "react";
import { RefreshButton } from "../frame/pull-to-refresh-view";
import styles from "./page-header.module.css";

/** The kit's bar at the top of a page. It stays there while the page scrolls. */
export function PageHeader({
  title,
  meta,
  parents,
  isRepeated,
  wrapBreadcrumb,
  children,
}: {
  title: string;
  /** Status beside the title. */
  meta?: ReactNode;
  /** The pages this one belongs to. Then the page has its title below, too. */
  parents?: ComponentProps<typeof Breadcrumb>["items"];
  /** Whether the page has its title below without having parents. */
  isRepeated?: boolean;
  /** Keep every part of the path in view, even on a phone. */
  wrapBreadcrumb?: boolean;
  /** What can be done with the whole page. */
  children?: ReactNode;
}) {
  return (
    <div
      data-status-bar="page"
      className={
        wrapBreadcrumb
          ? `${styles.header} ${styles.wrapBreadcrumb}`
          : styles.header
      }
    >
      <Bar
        title={title}
        meta={meta}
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
        actions={
          <>
            {children}
            <RefreshButton />
          </>
        }
      />
    </div>
  );
}
