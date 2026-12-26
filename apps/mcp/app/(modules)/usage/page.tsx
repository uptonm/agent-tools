import { Suspense } from "react";
import { requireOwner } from "../../../auth/clerk";
import { PageHeader } from "../../../design/page-header";
import { readPageUsageHistory } from "./history";
import { readPageLimits } from "./limits";
import styles from "./page.module.css";
import { PlanLimits } from "./plan-limits";
import { Providers } from "./providers";
import type { UsageSelection } from "./selection";
import { MissingSpend, Spend } from "./spend";

export const metadata = { title: "Usage" };

async function PlanReport({ userId }: { userId: string }) {
  const result = await readPageLimits(userId);
  return <PlanLimits result={result} now={Date.now()} />;
}

async function SpendReport({
  userId,
  selection,
}: {
  userId: string;
  selection: UsageSelection;
}) {
  const result = await readPageUsageHistory(userId, selection.days);
  return (
    <>
      <div className={styles.main}>
        {result.status === "unavailable" ? (
          <MissingSpend selection={selection} result={result} />
        ) : (
          <Spend
            snapshot={result.snapshot}
            selection={selection}
            stale={result.status === "stale"}
          />
        )}
      </div>
      <Providers
        snapshot={result.status === "unavailable" ? undefined : result.snapshot}
        selection={selection}
      />
    </>
  );
}

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Usage({ searchParams }: Props) {
  const [userId, { days, provider, model }] = await Promise.all([
    requireOwner(),
    searchParams,
  ]);
  const selectedProvider =
    typeof provider === "string" && /^[a-zA-Z]{1,24}$/.test(provider)
      ? provider
      : undefined;
  const selection: UsageSelection = {
    days: days === "7" ? 7 : 30,
    provider: selectedProvider,
    model:
      selectedProvider && typeof model === "string" && model.length <= 128
        ? model
        : undefined,
  };
  return (
    <>
      <PageHeader title="Usage" />
      <div className={styles.layout}>
        <Suspense fallback={<PlanLimits now={Date.now()} />}>
          <PlanReport userId={userId} />
        </Suspense>
        <Suspense
          key={selection.days}
          fallback={
            <div className={styles.main}>
              <MissingSpend selection={selection} />
            </div>
          }
        >
          <SpendReport userId={userId} selection={selection} />
        </Suspense>
      </div>
    </>
  );
}
