"use client";

import { Button, ProgressBar, TextLink } from "@agent-tools/design-kit";
import { useEffect, useRef, useState } from "react";
import type { ModelChoice, PoolName } from "../../../../db/queue";
import {
  type Provider,
  ProviderMark,
} from "../../../../design/worker-provider";
import { BUILDER_POOLS, REVIEWER_POOLS } from "../../../../queue/pools";
import type { ModelRow } from "./controls";
import styles from "./settings.module.css";
import type { UsageRoom } from "./usage";

export interface PoolRoute {
  pool: PoolName;
  next?: string;
  reason?: ModelChoice["reason"];
  note?: string;
  waiting: readonly string[];
}

export type ProviderRoom = Provider & { usage: UsageRoom };

const groups = [
  { label: "Builds", pools: BUILDER_POOLS },
  { label: "Reviews", pools: REVIEWER_POOLS },
];

interface Line {
  pool: PoolName;
  color: string;
  path: string;
}

export function Balance({
  models,
  routes,
  providers,
  reviewFrom,
  pool,
  select,
}: {
  models: readonly ModelRow[];
  routes: readonly PoolRoute[];
  providers: readonly ProviderRoom[];
  reviewFrom?: PoolName;
  pool: PoolName;
  select: (pool: PoolName) => void;
}) {
  const [expanded, expand] = useState(false);
  const diagram = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const next = (tier: PoolName) =>
    models.find(
      ({ id }) => id === routes.find(({ pool }) => pool === tier)?.next,
    );
  // biome-ignore lint/correctness/useExhaustiveDependencies: Changes to the routes or providers can replace the observed nodes.
  useEffect(() => {
    const element = diagram.current;
    if (!element) return;
    const tiers = [...element.querySelectorAll<HTMLElement>("[data-tier]")];
    const targets = [
      ...element.querySelectorAll<HTMLElement>("[data-provider]"),
    ];
    const read = () => {
      const { top, left } = element.getBoundingClientRect();
      setLines(
        tiers.flatMap((tier) => {
          const target = targets.find(
            (item) => item.dataset.provider === tier.dataset.goesTo,
          );
          if (!target) return [];
          const from = tier.getBoundingClientRect();
          const to = target.getBoundingClientRect();
          const x1 = from.right - left;
          const x2 = to.left - left;
          const y1 = from.top + from.height / 2 - top;
          const y2 = to.top + to.height / 2 - top;
          const mid = (x1 + x2) / 2;
          return [
            {
              pool: tier.dataset.tier as PoolName,
              color: target.dataset.color ?? "accent",
              path: `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`,
            },
          ];
        }),
      );
    };
    const observer = new ResizeObserver(read);
    for (const item of [element, ...tiers, ...targets]) observer.observe(item);
    read();
    return () => observer.disconnect();
  }, [routes, providers]);

  return (
    <section className={styles.balance} aria-label="Where the next task goes">
      <h3>Where the next task goes</h3>
      <div className={styles.diagram} ref={diagram}>
        <div className={styles.tiers}>
          {groups.map(({ label, pools }) => (
            <div key={label} className={styles.tierGroup}>
              <h4>{label}</h4>
              {pools.map((name) => {
                const model = next(name);
                return (
                  <Button
                    key={name}
                    className={styles.tier}
                    variant="secondary"
                    aria-pressed={pool === name}
                    data-tier={name}
                    data-goes-to={model?.provider.id}
                    onClick={() => select(name)}
                  >
                    <span>{name}</span>
                    <span className={styles.caption}>
                      {model ? (
                        <>
                          <ProviderMark provider={model.provider} named />
                          <span>{model.name}</span>
                        </>
                      ) : (
                        routes.find(({ pool }) => pool === name)?.note
                      )}
                    </span>
                  </Button>
                );
              })}
            </div>
          ))}
        </div>
        {lines.length > 0 && (
          <svg aria-hidden="true" className={styles.lines}>
            {lines
              .toSorted(
                (a, b) => Number(a.pool === pool) - Number(b.pool === pool),
              )
              .map((line) => (
                <path
                  key={line.pool}
                  d={line.path}
                  stroke={`var(--${line.color})`}
                  strokeWidth={line.pool === pool ? 5 : 2.5}
                  opacity={line.pool === pool ? 1 : 0.5}
                  fill="none"
                />
              ))}
          </svg>
        )}
        <div className={styles.capacity} data-expanded={expanded}>
          <Button
            variant="ghost"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
            iconEnd={expanded ? "chevron-down" : "chevron-right"}
          >
            Provider capacity
          </Button>
          <ul className={styles.providers} aria-label="Providers">
            {providers.map((provider) => {
              const { usage } = provider;
              const takes = routes.filter(
                ({ pool }) => next(pool)?.provider.id === provider.id,
              ).length;
              return (
                <li
                  key={provider.id}
                  data-provider={provider.id}
                  data-color={provider.color}
                  className={styles.provider}
                  style={{
                    borderInlineStartColor: takes
                      ? `var(--${provider.color})`
                      : undefined,
                  }}
                >
                  <div className={styles.providerHead}>
                    <span>
                      <ProviderMark provider={provider} />
                      {provider.name}
                    </span>
                    {usage.status === "fresh" && <span>{usage.left}%</span>}
                  </div>
                  {usage.status === "fresh" && (
                    <div
                      aria-hidden="true"
                      style={{ color: `var(--${provider.color})` }}
                      className={styles.meter}
                    >
                      <ProgressBar value={usage.left} />
                    </div>
                  )}
                  <p className="ls-help">
                    {usage.status === "fresh"
                      ? usage.pace
                      : usage.status === "stale"
                        ? "Usage is out of date"
                        : "Usage unavailable"}
                    {takes > 0 &&
                      ` · ${takes} ${takes === 1 ? "tier" : "tiers"}`}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <p className={`ls-help ${styles.capacityHelp}`} data-expanded={expanded}>
        Percent is room left. <TextLink href="/usage">See Usage</TextLink>
      </p>
      {reviewFrom && (
        <p className="ls-help">
          Reviews assume the {reviewFrom} model shown did the build.
        </p>
      )}
    </section>
  );
}
