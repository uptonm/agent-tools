import {
  type Provider,
  ProviderMark,
  providers,
} from "../../../design/worker-provider";
import { type UsageSelection, usageHref } from "../../../usage/selection";
import {
  dollars,
  processed,
  providerTotals,
  type Snapshot,
  share,
  sum,
  tokens,
} from "../../../usage/totals";
import styles from "./page.module.css";

export function Providers({
  snapshot,
  selection,
}: {
  snapshot?: Snapshot;
  selection: UsageSelection;
}) {
  const reported = snapshot ? providerTotals(snapshot) : [];
  const totalCost = snapshot ? sum(snapshot.rows).costUsd : 0;
  const all = new Map<string, Provider>(
    [...reported.map(({ provider }) => provider), ...providers].map((brand) => [
      brand.id,
      brand,
    ]),
  );
  const totals = new Map<string, (typeof reported)[number]>(
    reported.map((entry) => [entry.provider.id, entry]),
  );
  return (
    <section className={styles.providers} aria-labelledby="usage-providers">
      <header className={styles.railHeader}>
        <h2 id="usage-providers">Providers</h2>
        {snapshot && (
          <span className={styles.muted}>{reported.length} reporting</span>
        )}
      </header>
      <ul className={styles.rows}>
        {[...all.values()].map((provider) => {
          const entry = totals.get(provider.id);
          const cost = entry?.total;
          const priced =
            cost && (cost.costUsd > 0 || cost.records > cost.unpricedRecords);
          const info = (
            <>
              <span
                className={styles.dot}
                style={
                  entry ? { background: `var(--${provider.color})` } : undefined
                }
              />
              <ProviderMark provider={provider} />
              <span className={styles.providerInfo}>
                <strong>{provider.name}</strong>
                <span className={styles.muted}>
                  {entry?.sessions === undefined
                    ? snapshot
                      ? "No session count reported"
                      : "Usage history unavailable"
                    : `${entry.sessions.toLocaleString("en-US")} sessions`}
                </span>
              </span>
            </>
          );
          return (
            <li key={provider.id}>
              {entry ? (
                <a
                  className={styles.providerRow}
                  aria-current={
                    selection.provider === provider.id ? "true" : undefined
                  }
                  href={usageHref({
                    days: selection.days,
                    provider: provider.id,
                  })}
                >
                  {info}
                  <span className={styles.providerValues}>
                    <strong>{priced ? dollars(cost.costUsd) : "—"}</strong>
                    <span className={styles.muted}>
                      {priced && `${share(cost.costUsd, totalCost)} · `}
                      {cost?.records
                        ? `${tokens(processed(cost))} tokens`
                        : "No records reported"}
                    </span>
                  </span>
                </a>
              ) : (
                <div className={styles.providerRow}>{info}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
