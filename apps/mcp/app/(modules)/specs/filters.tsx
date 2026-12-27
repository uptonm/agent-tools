"use client";
import {
  InlineAlert,
  SkeletonRows,
  Tabs,
  TextLink,
} from "@agent-tools/design-kit";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { GuidedSearch } from "../guided-search";
import styles from "./page.module.css";
import {
  reviewStates,
  type SpecField,
  savedSpecs,
  sourceStates,
  specFilters,
  specQuery,
} from "./spec-filters";

export function SearchSpecs({
  query,
  repos,
  areas,
  count,
  children,
  lookup,
}: {
  children: ReactNode;
  lookup: (query: string) => Promise<ReactNode>;
  query: string;
  repos: Record<string, string>;
  areas: string[];
  count: number;
}) {
  const current = useSearchParams()?.toString() ?? query;
  const requested = specQuery(specFilters(new URLSearchParams(current)));
  const loaded = specQuery(specFilters(new URLSearchParams(query)));
  // Read the chip selection immediately from history. Only the results need a
  // new server render, since the owner’s full documents stay on the server.
  const [response, setResponse] = useState<{
    filter: string;
    rows: ReactNode;
  }>();
  useEffect(() => {
    if (requested === loaded || response?.filter === requested) return;
    let current = true;
    lookup(requested).then(
      (rows) => {
        if (current) setResponse({ filter: requested, rows });
      },
      () => {
        if (current)
          setResponse({
            filter: requested,
            rows: (
              <InlineAlert tone="warning">
                Couldn’t load these specs.{" "}
                <TextLink href={window.location.href}>Try again</TextLink>
              </InlineAlert>
            ),
          });
      },
    );
    return () => {
      current = false;
    };
  }, [requested, loaded, lookup, response?.filter]);
  useEffect(() => {
    if (window.location.search || window.location.hash) return;
    try {
      const saved = localStorage.getItem(savedSpecs);
      if (saved)
        window.history.replaceState(
          null,
          "",
          `/specs?${specQuery(specFilters(new URLSearchParams(saved)))}`,
        );
    } catch {
      /* Browser storage is optional. */
    }
  }, []);
  return (
    <>
      <GuidedSearch<SpecField>
        noun="spec"
        hideCount
        fold
        query={current}
        count={count}
        placeholder="Search spec contents"
        chips={specFilters(new URLSearchParams(current))}
        facets={{
          title: { label: "Title" },
          area: {
            label: "System",
            choices: Object.fromEntries(areas.map((area) => [area, area])),
          },
          repo: { label: "Repository", choices: repos, single: true },
          status: {
            label: "Review status",
            choices: reviewStates,
            single: true,
          },
          source: {
            label: "Source check",
            choices: sourceStates,
            single: true,
          },
          find: { label: "Search", single: true },
        }}
        preferenceKey={savedSpecs}
        filterQuery={specQuery}
        commit={(target) =>
          window.history.pushState(null, "", `/specs?${target}`)
        }
      />
      {requested === loaded ? (
        children
      ) : response?.filter === requested ? (
        response.rows
      ) : (
        <SkeletonRows rows={5} />
      )}
    </>
  );
}

export function SpecViews({
  query,
  accepted,
  changes,
  counts,
  check,
}: {
  query: string;
  accepted: ReactNode;
  changes: ReactNode;
  counts: { accepted: number; changes: number };
  check: ReactNode;
}) {
  const value =
    useSearchParams()?.get("view") ?? new URLSearchParams(query).get("view");
  const view =
    value === "changes" ||
    (value !== "accepted" && !counts.accepted && counts.changes)
      ? "changes"
      : "accepted";
  return (
    <>
      <div data-workspace-tabs className={styles.viewBar}>
        <Tabs
          label="Specs view"
          items={[
            { id: "accepted", label: "Accepted", count: counts.accepted },
            { id: "changes", label: "Changes", count: counts.changes },
          ]}
          value={view}
          onChange={(id) => {
            const params = new URLSearchParams(location.search);
            params.set("view", id);
            window.history.pushState(null, "", `/specs?${params}`);
          }}
        />
        {view === "accepted" ? check : <span>Pending review</span>}
      </div>
      <div hidden={view !== "accepted"}>{accepted}</div>
      <div hidden={view !== "changes"}>{changes}</div>
    </>
  );
}
