import {
  type Provider,
  ProviderMark,
  providerOf,
  providers,
} from "../../../design/worker-provider";
import type { Plan } from "./limits";
import styles from "./page.module.css";

export function Providers({ plans }: { plans: Plan[] }) {
  const all = new Map<string, Provider>(
    providers.map((brand) => [brand.id, brand]),
  );
  const withWindows = new Set<string>();
  for (const { provider, windows } of plans) {
    const brand = providerOf(provider);
    all.set(brand.id, brand);
    if (windows.length > 0) withWindows.add(brand.id);
  }
  return (
    <section className={styles.providers} aria-labelledby="usage-providers">
      <header className={styles.railHeader}>
        <h2 id="usage-providers">Providers</h2>
      </header>
      <ul className={styles.rows}>
        {[...all.values()].map((provider) => (
          <li className={styles.providerRow} key={provider.id}>
            <ProviderMark provider={provider} />
            <div>
              <strong>{provider.name}</strong>
              <span className={styles.muted}>
                {withWindows.has(provider.id)
                  ? "Plan limits reported"
                  : "No plan limits reported"}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
