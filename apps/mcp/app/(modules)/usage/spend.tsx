import { EmptyState, Icon } from "@agent-tools/design-kit";
import { ProviderMark, providerOf } from "../../../design/worker-provider";
import type { PageUsageHistory } from "../../../usage/history";
import { spendOf } from "../../../usage/report";
import { type UsageSelection, usageHref } from "../../../usage/selection";
import {
  dollars,
  period,
  processed,
  type Snapshot,
  share,
  type Totals,
  tokens,
  uncached,
} from "../../../usage/totals";
import { SnapshotAge } from "../snapshot-age";
import { Breakdown } from "./breakdown";
import { DailyCost } from "./daily-cost";
import styles from "./page.module.css";

const checked = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const missing = {
  "no-address": (
    <>
      Save a usage socket address in{" "}
      <a href="/connectors/t3-code">T3 Code settings</a>.
    </>
  ),
  "invalid-address": (
    <>
      Check the usage socket address in{" "}
      <a href="/connectors/t3-code">T3 Code settings</a>.
    </>
  ),
  "home-connection": (
    <>
      Check <a href="/home-connection">Home Connection</a> to read usage
      history.
    </>
  ),
  "home-connection-needs-update": (
    <>
      Update <a href="/home-connection">Home Connection</a> to read usage
      history.
    </>
  ),
  "relay-needs-update":
    "The T3 Code usage relay needs an update to supply usage history.",
  "source-unavailable":
    "The T3 Code usage history source did not respond with a usable report.",
  "no-history": "T3 Code has no cached history for this period yet.",
  scanning: "T3 Code is still scanning usage history for this period.",
};

function CostHeader() {
  return (
    <header className={styles.sectionHeader}>
      <h2 id="usage-cost">Estimated cost</h2>
    </header>
  );
}

export function MissingSpend({
  result,
}: {
  result?: Extract<PageUsageHistory, { status: "unavailable" }>;
}) {
  return (
    <section aria-labelledby="usage-cost" className={styles.spend}>
      <CostHeader />
      <EmptyState
        icon="activity"
        title={result ? "Usage history unavailable" : "Loading usage history"}
      >
        {result
          ? missing[result.reason]
          : "Reading the cached report from T3 Code."}
      </EmptyState>
    </section>
  );
}

function UsageNotes({
  snapshot,
  total,
  stale,
}: {
  snapshot: Snapshot;
  total: Totals;
  stale: boolean;
}) {
  const { incompleteSources, pendingAccess, readAt } = snapshot;
  return (
    <div className={styles.usageNotes}>
      <p>
        <Icon name="info" size={13} /> API-equivalent estimate
        {total.unpricedRecords > 0 && (
          <>
            {" "}
            excludes {share(total.unpricedRecords, total.records)} unpriced
            records
          </>
        )}
      </p>
      <SnapshotAge
        remaining={stale ? 0 : Date.parse(readAt) + 25_000 - Date.now()}
      >
        <p className={styles.historyWarning}>
          <Icon name="history" size={13} />
          Stale snapshot · Checked{" "}
          <time dateTime={readAt}>{checked.format(new Date(readAt))} UTC</time>
        </p>
      </SnapshotAge>
      {incompleteSources > 0 && (
        <p className={styles.historyWarning}>
          {incompleteSources}{" "}
          {incompleteSources === 1 ? "source is" : "sources are"} incomplete.
        </p>
      )}
      {pendingAccess > 0 && (
        <p className={styles.historyWarning}>
          {pendingAccess} {pendingAccess === 1 ? "source is" : "sources are"}{" "}
          waiting for access in T3 Code.
        </p>
      )}
    </div>
  );
}

function TokenTotals({
  total,
  snapshot,
}: {
  total?: Totals;
  snapshot?: Snapshot;
}) {
  const savings = snapshot?.cacheSavingsUsd;
  const partial = snapshot?.cacheSavingsStatus === "partial";
  const metrics = [
    ["Processed tokens", total ? tokens(processed(total)) : "Unavailable"],
    ["Cached input", total ? tokens(total.cachedInputTokens) : "Unavailable"],
    ["Uncached input", total ? tokens(uncached(total)) : "Unavailable"],
    ["Output", total ? tokens(total.outputTokens) : "Unavailable"],
    [
      partial ? "Cache savings (partial)" : "Cache savings",
      savings == null || snapshot?.cacheSavingsStatus === "unavailable"
        ? "Unavailable"
        : dollars(savings),
    ],
  ];
  return (
    <dl className={styles.tokenTotals}>
      {metrics.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Spend({
  snapshot,
  selection,
  stale,
}: {
  snapshot: Snapshot;
  selection: UsageSelection;
  stale: boolean;
}) {
  const {
    overview,
    rows,
    chartSeries,
    dates,
    total,
    sessions,
    noRecords,
    cost,
    noScopeData,
    models,
    days,
  } = spendOf(snapshot, selection, stale);
  const scope = selection.provider ? providerOf(selection.provider) : undefined;
  const sessionText =
    sessions === null
      ? undefined
      : `${sessions.toLocaleString("en-US")} sessions`;

  return (
    <>
      <section aria-labelledby="usage-cost" className={styles.spend}>
        <CostHeader />
        {scope && (
          <div className={styles.selection}>
            <a href={usageHref({ days: selection.days })}>All usage</a>
            <Icon name="chevron-right" size={12} />
            <ProviderMark provider={scope} />
            {selection.model ? (
              <>
                <a
                  href={usageHref({
                    days: selection.days,
                    provider: selection.provider,
                  })}
                >
                  {scope.name}
                </a>
                <Icon name="chevron-right" size={12} />
                <strong>{rows.length > 0 ? selection.model : "Model"}</strong>
              </>
            ) : (
              <strong>{scope.name}</strong>
            )}
          </div>
        )}
        {noScopeData ? (
          <EmptyState
            icon="activity"
            title="No usage reported for this selection"
          >
            Choose another date range or return to all usage.
          </EmptyState>
        ) : (
          <>
            <div className={styles.overview}>
              <p className={styles.totalCost}>
                {cost === null ? "Unavailable" : dollars(cost)}
              </p>
              <p className={styles.period}>
                {sessionText && <strong>{sessionText}</strong>}
                <span>
                  {period(snapshot.sinceDay, snapshot.untilDay)} · UTC
                </span>
              </p>
              <UsageNotes snapshot={snapshot} total={total} stale={stale} />
            </div>
            {dates.length > 1 && cost !== null && (
              <DailyCost days={dates} rows={rows} providers={chartSeries} />
            )}
            <TokenTotals
              total={noRecords ? undefined : total}
              snapshot={overview ? snapshot : undefined}
            />
          </>
        )}
      </section>
      {!noScopeData && (
        <Breakdown
          key={usageHref(selection)}
          selection={selection}
          totalCost={total.costUsd}
          models={models}
          days={days}
        />
      )}
    </>
  );
}
