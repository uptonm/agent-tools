import { SkeletonRows } from "@agent-tools/design-kit";
import { PageHeader } from "../../../design/page-header";
import styles from "./page.module.css";

export function Skeleton() {
  return (
    <div data-page-loading>
      <PageHeader title="Activity" />
      <div className={styles.activity}>
        <div
          className={`${styles.ledger} ${styles.loading}`}
          role="status"
          aria-busy="true"
        >
          <span className="ls-sr">Loading activity…</span>
          <SkeletonRows rows={5} />
        </div>
      </div>
    </div>
  );
}
