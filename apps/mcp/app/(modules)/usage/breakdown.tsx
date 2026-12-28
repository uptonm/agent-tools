"use client";

import { Button, Tabs } from "@agent-tools/design-kit";
import { useState } from "react";
import { ProviderMark, providerOf } from "../../../design/worker-provider";
import { type UsageSelection, usageHref } from "../../../usage/selection";
import { dollars, ratio, share, tokens } from "../../../usage/totals";
import styles from "./page.module.css";

export type BreakdownRow = {
  id: string;
  name: string;
  provider?: string;
  model?: string;
  cost: number | null;
  tokens: number | null;
};

const PER_PAGE = 7;

export function Breakdown({
  selection,
  totalCost,
  models,
  days,
}: {
  selection: UsageSelection;
  totalCost: number;
  models: BreakdownRow[];
  days: BreakdownRow[];
}) {
  const [group, setGroup] = useState("Model");
  const [page, setPage] = useState(0);
  const byDay = group === "Day" || Boolean(selection.model);
  const rows = byDay
    ? days.slice(page * PER_PAGE, (page + 1) * PER_PAGE)
    : models;
  const pages = Math.ceil(days.length / PER_PAGE);

  return (
    <section className={styles.breakdown} aria-labelledby="usage-breakdown">
      <header className={styles.sectionHeader}>
        <h2 id="usage-breakdown">{selection.model ? "By day" : "Breakdown"}</h2>
        {!selection.model && (
          <div data-workspace-tabs>
            <Tabs
              label="Group usage by"
              value={group}
              items={["Model", "Day"].map((id) => ({ id, label: id }))}
              onChange={(value) => {
                setGroup(value);
                setPage(0);
              }}
            />
          </div>
        )}
      </header>
      {rows.length === 0 ? (
        <p className={styles.note}>No model usage reported in this period.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table} aria-labelledby="usage-breakdown">
            <thead>
              <tr>
                <th scope="col">{byDay ? "Day" : "Model"}</th>
                <th scope="col">Cost</th>
                <th scope="col">Share</th>
                <th scope="col">Tokens</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const provider = row.provider && providerOf(row.provider);
                const model = provider && (
                  <>
                    <ProviderMark provider={provider} />
                    <span className={styles.modelLabel}>
                      <strong>{row.name}</strong>
                      <small>{provider.name}</small>
                    </span>
                  </>
                );
                return (
                  <tr key={row.id} data-list-row={row.model ? "" : undefined}>
                    <th scope="row" data-list-title>
                      {row.model ? (
                        <a
                          className={styles.modelLabelLink}
                          href={usageHref({
                            days: selection.days,
                            provider: row.provider,
                            model: row.model,
                          })}
                        >
                          {model}
                        </a>
                      ) : (
                        <span className={styles.modelLabelLink}>
                          {model || row.name}
                        </span>
                      )}
                    </th>
                    <td className={styles.cost}>
                      {row.cost === null ? "—" : dollars(row.cost)}
                    </td>
                    <td>
                      <span className={styles.shareCell}>
                        {row.cost !== null && totalCost > 0 && (
                          <span
                            className={styles.shareMeter}
                            aria-hidden="true"
                          >
                            <span
                              style={{
                                width: `${ratio(row.cost, totalCost)}%`,
                                background: provider
                                  ? `var(--${provider.color})`
                                  : undefined,
                              }}
                            />
                          </span>
                        )}
                        {row.cost === null ? "—" : share(row.cost, totalCost)}
                      </span>
                    </td>
                    <td>{row.tokens === null ? "—" : tokens(row.tokens)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {byDay && pages > 1 && (
        <div className={styles.pager}>
          <span>
            Page {page + 1} of {pages}
          </span>
          <Button
            size="sm"
            icon="chevron-left"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <Button
            size="sm"
            iconEnd="chevron-right"
            disabled={page === pages - 1}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </section>
  );
}
