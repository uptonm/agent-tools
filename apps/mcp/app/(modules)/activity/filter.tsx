"use client";

import { BottomSheet, Button, IconButton, Tabs } from "@agent-tools/design-kit";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  activityQuery,
  type Chosen,
  readChosen,
  type View,
} from "../../../activity/selection";
import { directoryFilters, directoryQuery } from "../directory-filters";
import { GuidedSearch } from "../guided-search";
import styles from "./filter.module.css";

type Option = { value: string; label: string };
const preference = "agent-tools.activity.filters.v1";
const choices = (options: Option[]) =>
  Object.fromEntries(
    options
      .filter(({ value }) => value)
      .map(({ value, label }) => [value, label]),
  );
function address(target: string) {
  return `/activity?${target || "filters=all"}`;
}

export function Filter({
  chosen,
  tabs,
  actors,
  connectors,
  breakdown,
}: {
  chosen: Chosen;
  tabs: { id: View; label: string; count: number }[];
  actors: Option[];
  connectors: Option[];
  breakdown: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const facets = {
    actor: { label: "Agent", choices: choices(actors), single: true },
    connector: {
      label: "Connector",
      choices: choices(connectors),
      single: true,
    },
    via: { label: "Source", choices: { cli: "CLI", mcp: "MCP" }, single: true },
    find: { label: "Search", single: true },
  };
  const query = activityQuery(chosen).toString();
  // Keep the typed query in the input until Enter turns it into a chip.
  // Matching is server-side because the ledger and its counts share one snapshot.
  const [base, setBase] = useState<string>();
  const draft = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onPreview = useCallback(
    (next?: string) => {
      clearTimeout(timer.current);
      if (next) {
        const original = window.location.search.slice(1);
        setBase((current) => current ?? original);
        draft.current = next;
        timer.current = setTimeout(
          () => router.replace(address(next), { scroll: false }),
          250,
        );
        return;
      }
      // Backspacing to an empty input must remove a live preview too.
      // A submitted value, in contrast, stays in the URL as a committed chip.
      if (
        draft.current &&
        document.activeElement instanceof HTMLInputElement &&
        !document.activeElement.value.trim()
      ) {
        const params = new URLSearchParams(window.location.search);
        params.delete("q");
        router.replace(address(params.toString()), { scroll: false });
      }
      draft.current = undefined;
      setBase(undefined);
    },
    [router],
  );

  useEffect(() => {
    if (window.location.search || window.location.hash) return;
    try {
      const saved = localStorage.getItem(preference);
      if (saved) {
        const filters = readChosen(
          Object.fromEntries(new URLSearchParams(saved)),
        );
        const next = activityQuery(filters).toString();
        if (next) router.replace(address(next), { scroll: false });
      }
    } catch {
      /* Storage is optional. */
    }
  }, [router]);

  function navigate(next: string) {
    clearTimeout(timer.current);
    draft.current = undefined;
    setBase(undefined);
    router.push(address(next), { scroll: false });
  }
  function selectView(view?: View) {
    const params = new URLSearchParams(draft.current ?? window.location.search);
    params.delete("show");
    if (view && view !== "all") params.set("view", view);
    else params.delete("view");
    navigate(params.toString());
  }
  const filters = base ?? query;
  return (
    <>
      <GuidedSearch<string>
        key={chosen.show ?? chosen.view ?? "all"}
        noun="call"
        hideCount
        fold
        query={filters}
        count={0}
        maxLength={200}
        placeholder="Search calls"
        chips={directoryFilters(facets, filters)}
        facets={facets}
        preferenceKey={preference}
        filterQuery={(chips, previous) =>
          directoryQuery(facets, chips, previous)
        }
        commit={navigate}
        onPreview={onPreview}
      />
      <div className={styles.controls}>
        <div className={styles.tabs} data-workspace-tabs>
          <Tabs
            label="Call type"
            value={chosen.view ?? "all"}
            onChange={(view) => selectView(view as View)}
            items={tabs}
          />
        </div>
        {breakdown && (
          <IconButton
            className={styles.breakdown}
            icon="panel"
            label="Activity breakdown"
            size="sm"
            variant="ghost"
            onClick={() => setOpen(true)}
          />
        )}
      </div>
      {chosen.show && (
        <div>
          <Button
            size="sm"
            variant="ghost"
            iconEnd="x"
            onClick={() => selectView(chosen.view)}
          >
            Changes only
          </Button>
        </div>
      )}
      <BottomSheet
        open={open}
        title="Activity breakdown"
        onClose={() => setOpen(false)}
      >
        {/* A link in here changes the ledger behind the sheet. */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: A link sends a click when Enter is pressed. */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: It only listens to the links in it. */}
        <div
          className={styles.sheet}
          data-flat-workspace
          onClick={({ target }) => {
            if ((target as Element).closest("a")) setOpen(false);
          }}
        >
          {breakdown}
        </div>
      </BottomSheet>
    </>
  );
}
