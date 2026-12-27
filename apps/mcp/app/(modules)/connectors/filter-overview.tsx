"use client";

import type { ReactNode } from "react";
import { GROUPS } from "../../../services/groups";
import { count } from "../../../texts/hidden";
import type { Values } from "../directory-filters";
import { DirectorySearch, useDirectorySearch } from "../directory-search";
import styles from "./connected.module.css";

export interface Item {
  id: string;
  services: { words: string; fields: Values }[];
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
  const search = useDirectorySearch("connector", {
    status: {
      label: "Status",
      choices: {
        working: "Working",
        attention: "Needs you",
        reauthorize: "Needs reauthorization",
        waiting: "Waiting for Home Connection",
        problem: "Needs attention",
      },
    },
    category: { label: "Category", choices: GROUPS },
    location: {
      label: "Location",
      choices: { hosted: "Hosted", "home-box": "Local" },
    },
    name: { label: "Name" },
    agent: { label: "Agent" },
  });
  const matches = ({ services }: Item) =>
    services.some(({ words, fields }) => search.matches(words, fields));
  const incidents = attention.filter(matches);
  const rows = working.filter(matches);
  return (
    <>
      <DirectorySearch search={search} placeholder="Search connectors" fold />
      {!search.active && health}
      {incidents.length > 0 && (
        <section aria-labelledby="needs-you">
          <header className={styles.attentionHeading}>
            <h2 id="needs-you">Needs you</h2>
            {count(incidents.length, "issue")}
          </header>
          <div className={styles.incidents}>
            {incidents.map(({ id, content }) => (
              <div key={id}>{content}</div>
            ))}
          </div>
        </section>
      )}
      {incidents.length + rows.length === 0 && (
        <p className={styles.empty} role="status">
          No connectors match your search.
        </p>
      )}
      {rows.length > 0 && (
        <section aria-labelledby="working-connectors">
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
        </section>
      )}
      {!search.active && children}
    </>
  );
}
