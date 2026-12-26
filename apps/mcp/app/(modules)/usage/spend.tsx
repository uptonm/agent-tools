import { EmptyState, Icon } from "@agent-tools/design-kit";
import { ProviderMark, providerOf } from "../../../design/worker-provider";
import { Breakdown, type BreakdownRow } from "./breakdown";
import { DailyCost } from "./daily-cost";
import type { PageUsageHistory } from "./history";
import styles from "./page.module.css";
import { RangePicker } from "./range-picker";
import { type UsageSelection, usageHref } from "./selection";
import {
  type Bucket,
  daysOf,
  dollars,
  grouped,
  period,
  processed,
  providerTotals,
  type Snapshot,
  share,
  shortDay,
  sum,
  type Totals,
  tokens,
  uncached,
} from "./totals";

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

function CostHeader({ selection }: { selection: UsageSelection }) {
  return (
    <header className={styles.sectionHeader}>
      <h2 id="usage-cost">Estimated cost</h2>
      <RangePicker selection={selection} />
    </header>
  );
}

export function MissingSpend({
  selection,
  result,
}: {
  selection: UsageSelection;
  result?: Extract<PageUsageHistory, { status: "unavailable" }>;
}) {
  return (
    <section aria-labelledby="usage-cost" className={styles.spend}>
      <CostHeader selection={selection} />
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
      {stale && (
        <p className={styles.historyWarning}>
          <Icon name="history" size={13} />
          Stale snapshot · Checked{" "}
          <time dateTime={readAt}>{checked.format(new Date(readAt))} UTC</time>
        </p>
      )}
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

function modelRows(rows: Bucket[]): BreakdownRow[] {
  return [
    ...grouped(rows, ({ provider, model }) =>
      JSON.stringify([provider, model]),
    ),
  ]
    .flatMap(([id, group]) => {
      const first = group[0];
      if (!first) return [];
      const total = sum(group);
      return [
        {
          id,
          name: first.model ?? "Unknown model",
          provider: first.provider,
          model: first.model ?? undefined,
          cost: costOf(total),
          tokens: processed(total),
        },
      ];
    })
    .sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1));
}

function costOf(total: Totals) {
  return total.records > 0 && total.unpricedRecords === total.records
    ? null
    : total.costUsd;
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
  const overview = !selection.provider;
  const scope = selection.provider ? providerOf(selection.provider) : undefined;
  const rows = overview
    ? snapshot.rows
    : snapshot.rows.filter(
        (row) =>
          row.provider === selection.provider &&
          (selection.model === undefined || row.model === selection.model),
      );
  const byProvider = providerTotals(snapshot);
  const chartSeries = overview
    ? byProvider
    : byProvider.filter((entry) => entry.provider.id === selection.provider);
  const dates = daysOf(snapshot);
  const total = sum(rows);
  const sessionCounts = overview
    ? snapshot.providers
    : snapshot.providers.filter(
        (entry) => entry.provider === selection.provider,
      );
  const sessionText =
    !selection.model &&
    sessionCounts.length > 0 &&
    `${sessionCounts.reduce((count, row) => count + row.sessions, 0).toLocaleString("en-US")} sessions`;
  const byDay = grouped(rows, (row) => row.day);
  const partial =
    snapshot.incompleteSources > 0 || snapshot.pendingAccess > 0 || stale;
  const noRecords = rows.length === 0 && partial;
  const cost = noRecords ? null : costOf(total);
  const noScopeData = !overview && rows.length === 0 && !sessionText;

  return (
    <>
      <section aria-labelledby="usage-cost" className={styles.spend}>
        <CostHeader selection={selection} />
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
          models={modelRows(rows)}
          days={dates.toReversed().map((day) => {
            const entries = byDay.get(day);
            const total = sum(entries ?? []);
            const unreported = !entries && partial;
            return {
              id: day,
              name: shortDay(day),
              cost: unreported ? null : costOf(total),
              tokens: unreported ? null : processed(total),
            };
          })}
        />
      )}
    </>
  );
}
