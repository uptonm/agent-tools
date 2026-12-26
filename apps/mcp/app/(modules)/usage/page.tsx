import { EmptyState } from "@agent-tools/design-kit";
import { Suspense } from "react";
import { requireOwner } from "../../../auth/clerk";
import { PageHeader } from "../../../design/page-header";
import { readPageLimits } from "./limits";
import styles from "./page.module.css";
import { PlanLimits } from "./plan-limits";
import { Providers } from "./providers";

export const metadata = { title: "Usage" };

async function PlanReport({ userId }: { userId: string }) {
  const result = await readPageLimits(userId);
  return (
    <>
      <PlanLimits result={result} now={Date.now()} />
      <UsageHistory />
      <Providers plans={result.status === "available" ? result.plans : []} />
    </>
  );
}

function UsageHistory() {
  return (
    <div className={styles.main}>
      <section aria-labelledby="usage-cost">
        <header className={styles.sectionHeader}>
          <h2 id="usage-cost">Estimated cost</h2>
        </header>
        <EmptyState icon="activity" title="Usage history unavailable">
          Cost, sessions, tokens and cache savings aren't available on this page
          yet.
        </EmptyState>
      </section>
      <section aria-labelledby="usage-breakdown" className={styles.breakdown}>
        <header className={styles.sectionHeader}>
          <h2 id="usage-breakdown">Breakdown</h2>
        </header>
        <p className={styles.note}>
          Daily and model summaries need usage history.
        </p>
      </section>
    </div>
  );
}

export default async function Usage() {
  const userId = await requireOwner();
  return (
    <>
      <PageHeader title="Usage" />
      <div className={styles.layout}>
        <Suspense
          fallback={
            <>
              <PlanLimits now={Date.now()} />
              <UsageHistory />
            </>
          }
        >
          <PlanReport userId={userId} />
        </Suspense>
      </div>
    </>
  );
}
