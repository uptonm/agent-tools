import { BrandMark, Icon } from "@agent-tools/design-kit";
import type { Plan } from "./limits";
import styles from "./page.module.css";

const providers = [
  {
    id: "claude",
    name: "Claude Code",
    mark: "claudecode-color",
    color: "orange",
  },
  { id: "codex", name: "Codex", mark: "codex-color", color: "info" },
  { id: "cursor", name: "Cursor", mark: "cursor", color: "violet", mono: true },
  { id: "grok", name: "Grok Build", mark: "grok", color: "teal", mono: true },
  {
    id: "opencode",
    name: "OpenCode",
    mark: "opencode",
    color: "text-muted",
    mono: true,
  },
  {
    id: "antigravity",
    name: "Antigravity",
    mark: "antigravity-color",
    color: "accent",
  },
] as const;

interface Provider {
  id: string;
  name: string;
  color: string;
  mark?: string;
  mono?: boolean;
}

const aliases = new Map([
  ["claudeagent", "claude"],
  ["claudecode", "claude"],
  ["grokbuild", "grok"],
]);

export function providerOf(driver: string): Provider {
  const key = driver.toLowerCase().replaceAll(/[-_]/g, "");
  const id = aliases.get(key) ?? key;
  return (
    providers.find((provider) => provider.id === id) ?? {
      id,
      name: driver,
      color: "text-muted",
    }
  );
}

export function ProviderMark({ provider }: { provider: Provider }) {
  return provider.mark ? (
    <BrandMark
      size={16}
      src={`/logos/providers/${provider.mark}.svg`}
      mono={provider.mono}
    />
  ) : (
    <Icon name="terminal" size={16} />
  );
}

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
