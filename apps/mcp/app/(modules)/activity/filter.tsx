"use client";

import {
  BottomSheet,
  Button,
  IconButton,
  SearchField,
  Select,
  Tabs,
} from "@agent-tools/design-kit";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./filter.module.css";
import { activityHref, type Chosen, type View } from "./selection";

type Option = { value: string; label: string };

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
  /** The rail, for a window that's too narrow to show it beside the ledger. */
  breakdown: ReactNode;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(chosen.q ?? "");
  const [open, setOpen] = useState<"filters" | "breakdown">();
  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(typing.current), []);
  useEffect(() => {
    if (typing.current === undefined) setQuery(chosen.q ?? "");
  }, [chosen.q]);

  function navigate(next: Chosen, replace = false) {
    clearTimeout(typing.current);
    typing.current = undefined;
    const href = activityHref({ ...chosen, q: query, ...next });
    if (replace) router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  }

  function search(value: string) {
    setQuery(value);
    clearTimeout(typing.current);
    typing.current = setTimeout(() => navigate({ q: value }, true), 250);
  }

  const tabControl = (
    <Tabs
      label="Call type"
      value={chosen.view ?? "all"}
      onChange={(view) => navigate({ view: view as View, show: undefined })}
      items={tabs}
    />
  );
  const facets = (
    <>
      <Select
        value={chosen.actor ?? ""}
        options={actors}
        onChange={(actor) => navigate({ actor })}
        placeholder="Agent"
      />
      <Select
        value={chosen.connector ?? ""}
        options={connectors}
        onChange={(connector) => navigate({ connector })}
        placeholder="Connector"
      />
    </>
  );
  const filtered = chosen.view && chosen.view !== "all";
  return (
    <div className={styles.controls}>
      <div className={styles.tabs}>{tabControl}</div>
      <search className={styles.search}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            navigate({ q: query }, true);
          }}
        >
          <SearchField
            value={query}
            onChange={search}
            placeholder="Search calls or UPT tickets"
          />
        </form>
      </search>
      <div className={styles.facets}>{facets}</div>
      <div className={styles.mobile}>
        <Button size="touch" icon="sliders" onClick={() => setOpen("filters")}>
          Filters
          {(filtered ||
            chosen.actor ||
            chosen.connector ||
            chosen.via ||
            chosen.show) &&
            " · On"}
        </Button>
        {breakdown && (
          <IconButton
            icon="panel"
            label="Activity breakdown"
            size="touch"
            variant="secondary"
            onClick={() => setOpen("breakdown")}
          />
        )}
      </div>
      <BottomSheet
        open={open === "filters"}
        title="Filter activity"
        onClose={() => setOpen(undefined)}
        footer={
          <Button size="touch" onClick={() => setOpen(undefined)}>
            Done
          </Button>
        }
      >
        <div className={styles.sheet}>
          {tabControl}
          <div className={styles.sheetFacets}>{facets}</div>
          <Select
            value={chosen.via ?? ""}
            onChange={(via) =>
              navigate({
                via: via === "mcp" || via === "cli" ? via : undefined,
              })
            }
            options={[
              { value: "", label: "All sources" },
              { value: "mcp", label: "MCP" },
              { value: "cli", label: "CLI" },
            ]}
          />
        </div>
      </BottomSheet>
      <BottomSheet
        open={open === "breakdown"}
        title="Activity breakdown"
        onClose={() => setOpen(undefined)}
      >
        {/* A link in here changes the ledger behind the sheet. */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: A link sends a click when Enter is pressed. */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: It only listens to the links in it. */}
        <div
          className={styles.sheet}
          onClick={({ target }) => {
            if ((target as Element).closest("a")) setOpen(undefined);
          }}
        >
          {breakdown}
        </div>
      </BottomSheet>
    </div>
  );
}
