"use client";

import type { ReactNode } from "react";
import { DirectorySearch, useDirectorySearch } from "../directory-search";
import styles from "./roster.module.css";

const states = {
  active: "Active",
  paused: "Paused",
  waiting: "Waiting",
  disconnected: "Disconnected",
  failed: "Sign-in failed",
};
const types = { web: "Web", machine: "Machine" };

export interface DirectoryEntry {
  name: string;
  address: string;
  status: keyof typeof states;
  type: keyof typeof types;
  row: ReactNode;
}

/** Filter only the names and sign-in details shown here. The row, including its
 * owner actions, stays on the server. */
export function AgentDirectory({
  entries,
  children,
}: {
  entries: DirectoryEntry[];
  children: ReactNode;
}) {
  const search = useDirectorySearch("agent", {
    name: { label: "Name" },
    status: { label: "Status", choices: states, single: true },
    type: { label: "Sign-in type", choices: types, single: true },
    address: { label: "Address" },
  });
  if (!entries.length) return children;
  const matches = entries.filter(({ name, address, status, type }) =>
    search.matches([name, address, states[status], types[type]].join(" "), {
      name,
      address,
      status,
      type,
    }),
  );
  const waiting = matches.filter(({ status }) => status === "waiting");
  const signedIn = matches.filter(
    ({ status, type }) =>
      type === "web" && (status === "paused" || status === "active"),
  );
  const machines = matches.filter(
    ({ status, type }) => type === "machine" && status !== "waiting",
  );
  const out = matches.filter(
    ({ status, type }) =>
      type === "web" && (status === "failed" || status === "disconnected"),
  );
  return (
    <>
      <DirectorySearch search={search} placeholder="Search agents" fold />
      {children}
      {waiting.map(({ row }) => row)}
      {matches.length === 0 && (
        <p className={styles.noHistory} role="status">
          No agents match your search.
        </p>
      )}
      {(
        [
          ["Signed-in agents", signedIn],
          ["Other sign-ins", out],
          ["Agents signed in from machines", machines],
        ] as const
      ).map(
        ([label, rows]) =>
          rows.length > 0 && (
            <section key={label} className={styles.directoryGroup}>
              <header className={styles.sectionHead}>
                <h2>{label}</h2>
                <span>{rows.length}</span>
              </header>
              {rows.map(({ row }) => row)}
            </section>
          ),
      )}
    </>
  );
}
