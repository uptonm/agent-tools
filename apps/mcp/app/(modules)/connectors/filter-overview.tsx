"use client";

import { Card, SearchField } from "@agent-tools/design-kit";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { count } from "../../../texts/hidden";
import styles from "./connected.module.css";

interface Item {
  id: string;
  words: string;
  content: ReactNode;
}

export function FilterOverview({
  attention,
  working,
  health,
  columns,
  children,
}: {
  attention: Item[];
  working: Item[];
  health: ReactNode;
  columns: ReactNode;
  children: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const search = useRef<HTMLElement>(null);
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input, textarea, select, [contenteditable]")
      )
        return;
      const input = search.current?.querySelector("input");
      if (!input) return;
      event.preventDefault();
      input.focus();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = ({ words }: Item) =>
    terms.every((term) => words.toLowerCase().includes(term));
  const incidents = attention.filter(matches);
  const rows = working.filter(matches);
  return (
    <>
      {incidents.length > 0 && (
        <section aria-labelledby="needs-you">
          <header className={styles.attentionHeading}>
            <h1 id="needs-you">Needs you</h1>
            {count(incidents.length, "issue")}
          </header>
          <div className={styles.incidents}>
            {incidents.map(({ id, content }) => (
              <div key={id}>{content}</div>
            ))}
          </div>
        </section>
      )}
      <div className={styles.overview}>
        {health}
        <search ref={search} aria-label="Connectors">
          <SearchField
            id="connector-search"
            placeholder="Search connectors"
            value={query}
            onChange={setQuery}
            kbd="/"
          />
          <label className="sr-only" htmlFor="connector-search">
            Search connectors
          </label>
        </search>
      </div>
      {incidents.length + rows.length === 0 && (
        <p className={styles.empty} role="status">
          No connectors match your search.
        </p>
      )}
      {rows.length > 0 && (
        <section aria-labelledby="working-connectors">
          <Card flush>
            <header className={styles.heading}>
              <h2 id="working-connectors">Working</h2>
              <span>{count(rows.length, "connector")}</span>
            </header>
            {columns}
            <ul className={styles.rows}>
              {rows.map(({ id, content }) => (
                <li key={id}>{content}</li>
              ))}
            </ul>
          </Card>
        </section>
      )}
      {children}
    </>
  );
}
