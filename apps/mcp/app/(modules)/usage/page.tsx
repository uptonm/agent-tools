import { Suspense } from "react";
import { requireOwner } from "../../../auth/clerk";
import { SidePanel } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import {
  type PageUsageHistory,
  readPageUsageHistory,
} from "../../../usage/history";
import { readPageLimits } from "../../../usage/limits";
import type { UsageSelection } from "../../../usage/selection";
import { livePage } from "../live-page";
import styles from "./page.module.css";
import { PlanLimits, planSummary } from "./plan-limits";
import { Providers } from "./providers";
import { RangePicker } from "./range-picker";
import { MissingSpend, Spend } from "./spend";
import { UsagePanel } from "./usage-panel";

export const metadata = { title: "Usage" };

type Report = { history: Promise<PageUsageHistory>; selection: UsageSelection };

async function PlanReport({
  userId,
  history,
  selection,
}: { userId: string } & Report) {
  const result = await readPageLimits(userId);
  const now = Date.now();
  return (
    <UsagePanel {...planSummary(result, now)}>
      <PlanLimits result={result} now={now} />
      <Suspense fallback={<Providers selection={selection} />}>
        <ProviderReport history={history} selection={selection} />
      </Suspense>
    </UsagePanel>
  );
}

async function ProviderReport({ history, selection }: Report) {
  const result = await history;
  return (
    <Providers
      snapshot={result.status === "unavailable" ? undefined : result.snapshot}
      selection={selection}
    />
  );
}

async function SpendReport({ history, selection }: Report) {
  const result = await history;
  return result.status === "unavailable" ? (
    <MissingSpend result={result} />
  ) : (
    <Spend
      snapshot={result.snapshot}
      selection={selection}
      stale={result.status === "stale"}
    />
  );
}

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function Usage({ searchParams }: Props) {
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
  // Resolve the same cached report for both surfaces, even if one streams first.
  const history = readPageUsageHistory(userId, selection.days);
  return (
    <>
      <PageHeader title="Usage">
        <RangePicker selection={selection} />
      </PageHeader>
      <div className={styles.layout} data-flat-workspace>
        <SidePanel title="Plans and providers">
          <Suspense fallback={<PlanLimits now={Date.now()} />}>
            <PlanReport
              userId={userId}
              history={history}
              selection={selection}
            />
          </Suspense>
        </SidePanel>
        <div className={styles.main}>
          <Suspense key={selection.days} fallback={<MissingSpend />}>
            <SpendReport history={history} selection={selection} />
          </Suspense>
        </div>
      </div>
    </>
  );
}

export default livePage("usage", Usage, "T3 Code usage");
