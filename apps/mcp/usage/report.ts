import type { UsageSelection } from "./selection";
import {
  type Bucket,
  daysOf,
  grouped,
  processed,
  providerTotals,
  type Snapshot,
  shortDay,
  sum,
  type Totals,
} from "./totals";

function modelRows(rows: Bucket[]) {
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

/** The Usage page and usage_get use these same aggregations and gaps. */
export function spendOf(
  snapshot: Snapshot,
  selection: UsageSelection,
  stale: boolean,
) {
  const overview = !selection.provider;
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
  const sessions =
    !selection.model && sessionCounts.length
      ? sessionCounts.reduce((count, row) => count + row.sessions, 0)
      : null;
  const byDay = grouped(rows, (row) => row.day);
  const partial =
    snapshot.incompleteSources > 0 || snapshot.pendingAccess > 0 || stale;
  const noRecords = rows.length === 0 && partial;
  const noScopeData = !overview && rows.length === 0 && sessions === null;
  return {
    overview,
    rows,
    chartSeries,
    dates,
    total,
    sessions,
    noRecords,
    noScopeData,
    cost: noRecords || noScopeData ? null : costOf(total),
    models: modelRows(rows),
    days: noScopeData
      ? []
      : dates.toReversed().map((day) => {
          const entries = byDay.get(day);
          const total = sum(entries ?? []);
          const unreported = !entries && partial;
          return {
            id: day,
            name: shortDay(day),
            cost: unreported ? null : costOf(total),
            tokens: unreported ? null : processed(total),
          };
        }),
  };
}
