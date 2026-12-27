"use client";

import { SearchField, TextLink } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { GROUPS } from "../../../../services/groups";
import { DirectorySearch, useDirectorySearch } from "../../directory-search";
import styles from "./page.module.css";

interface Service {
  id: string;
  words: string;
  fields: {
    name: string;
    category: keyof typeof GROUPS;
    location: string;
    reads: readonly string[];
    writes: readonly string[];
  };
  content: ReactNode;
}

export function Catalog({
  items,
  legend,
  query,
}: {
  items: Service[];
  legend: ReactNode;
  query: string;
}) {
  const search = useDirectorySearch(
    "service",
    {
      category: { label: "Category", choices: GROUPS },
      location: {
        label: "Location",
        choices: { hosted: "Hosted", "home-box": "Local" },
      },
      name: { label: "Name" },
      reads: { label: "Reads" },
      writes: { label: "Writes" },
    },
    query,
  );
  const found = items.filter(({ words, fields }) =>
    search.matches(`${words} ${GROUPS[fields.category]}`, fields),
  );
  return (
    <div className={styles.catalog} data-search-layout>
      <h1 className="ls-sr">Add a connector</h1>
      <noscript>
        <form action="/connectors/add">
          <SearchField
            name="q"
            placeholder="Search connectors"
            aria-label="Search connectors"
            defaultValue={new URLSearchParams(query).get("q") ?? ""}
          />
        </form>
      </noscript>
      <DirectorySearch search={search} placeholder="Search connectors" fold />
      {Object.entries(GROUPS).map(([category, title]) => {
        const members = found.filter(
          ({ fields }) => fields.category === category,
        );
        return (
          members.length > 0 && (
            <section key={category} className={styles.group}>
              <h2>
                {title}
                <span>{members.length}</span>
              </h2>
              <ul>
                {members.map(({ id, content }) => (
                  <li key={id} className={styles.item}>
                    {content}
                  </li>
                ))}
              </ul>
            </section>
          )
        );
      })}
      {found.length === 0 && (
        <p role="status" className={styles.none}>
          No connector is about that.{" "}
          <TextLink href="/connectors/add?filters=all" inline>
            Show all of them
          </TextLink>
        </p>
      )}
      {found.some(({ fields }) => fields.location === "home-box") && legend}
    </div>
  );
}
