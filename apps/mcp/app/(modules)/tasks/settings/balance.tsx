"use client";

import { Button, ProgressBar, TextLink } from "@agent-tools/design-kit";
import { useEffect, useRef, useState } from "react";
import type { PoolName } from "../../../../db/queue";
import { ProviderMark } from "../../../../design/worker-provider";
import { BUILDER_POOLS, REVIEWER_POOLS } from "../../../../queue/pools";
import type { ModelRow } from "./controls";
import styles from "./settings.module.css";

export interface PoolRoute {
  pool: PoolName;
  next?: string;
  waiting: readonly string[];
}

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
  pool,
  select,
}: {
  models: readonly ModelRow[];
  routes: readonly PoolRoute[];
  pool: PoolName;
  select: (pool: PoolName) => void;
}) {
  const diagram = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const next = (tier: PoolName) =>
    models.find(
      ({ id }) => id === routes.find(({ pool }) => pool === tier)?.next,
    );
  const providers = Array.from(
    new Set(models.map(({ provider }) => provider.id)),
  ).flatMap((id) => {
    const model = models.find(({ provider }) => provider.id === id);
    return model ? [{ ...model.provider, left: model.left }] : [];
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: new routes or models change the nodes measured by the observer.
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
  }, [routes, models]);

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
                          <ProviderMark provider={model.provider} />
                          <span>
                            <span className="ls-sr">
                              {model.provider.name}{" "}
                            </span>
                            {model.name}
                          </span>
                        </>
                      ) : (
                        "Waiting for a model"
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
        <ul className={styles.providers} aria-label="Providers">
          {providers.map((provider) => {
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
                  {provider.left !== undefined && <span>{provider.left}%</span>}
                </div>
                {provider.left !== undefined && (
                  <div
                    style={{ color: `var(--${provider.color})` }}
                    className={styles.meter}
                  >
                    <ProgressBar value={provider.left} />
                  </div>
                )}
                <p className="ls-help">
                  {takes
                    ? `Next for ${takes} of ${routes.length} tiers`
                    : "Nothing next"}
                  {provider.left === undefined && " · Usage unknown"}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="ls-help">
        Percent is room left. <TextLink href="/usage">See Usage</TextLink>
      </p>
    </section>
  );
}
