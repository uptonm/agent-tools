"use client";

import { CountBadge, SectionHeader } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { DirectorySearch, useDirectorySearch } from "../directory-search";
import styles from "./fleet.module.css";

const kinds = { worker: "Worker", signedIn: "Signed in", revoked: "Revoked" };

export interface MachineEntry {
  name: string;
  system: string;
  status: string;
  group: string;
  type: keyof typeof kinds;
  row: ReactNode;
}

/** Filter only visible metadata. Capacity and urgent notices always cover the
 * entire fleet, and each machine's controls stay in its server-rendered row. */
export function MachineDirectory({
  entries,
  summary,
  add,
  glossary,
}: {
  entries: MachineEntry[];
  summary: ReactNode;
  add: ReactNode;
  glossary: ReactNode;
}) {
  const search = useDirectorySearch("machine", {
    name: { label: "Name" },
    system: { label: "System" },
    type: { label: "Type", choices: kinds, single: true },
    status: { label: "Status" },
  });
  const visible = entries.filter(({ name, system, type, status }) =>
    search.matches([name, system, kinds[type], status].join(" "), {
      name,
      system,
      type,
      status,
    }),
  );
  const workers = visible.filter(({ type }) => type === "worker");
  const other = visible.filter(({ type }) => type === "signedIn");
  const revoked = visible.filter(({ type }) => type === "revoked");
  const noWorkers = !entries.some(({ type }) => type === "worker");
  return (
    <>
      {entries.length > 0 && (
        <DirectorySearch search={search} placeholder="Search machines" fold />
      )}
      {summary}
      {entries.length > 0 && !visible.length && (
        <p className={styles.meta} role="status">
          No machines match your search.
        </p>
      )}
      {[...new Set(workers.map(({ group }) => group))].map((group) => {
        const rows = workers.filter((entry) => entry.group === group);
        return (
          <section key={group} aria-label={group} className={styles.group}>
            <SectionHeader title={group} count={rows.length} />
            {rows.map(({ row }) => row)}
          </section>
        );
      })}
      <div className={styles.utilities}>
        {other.length > 0 && (
          <details className={styles.utility} open={noWorkers || search.active}>
            <summary>
              Other signed-in machines <CountBadge count={other.length} />
            </summary>
            {other.map(({ row }) => row)}
            {glossary}
          </details>
        )}
        {add}
        {revoked.length > 0 && (
          <details className={styles.utility} open={search.active}>
            <summary>
              Revoked <CountBadge count={revoked.length} />
            </summary>
            {revoked.map(({ row }) => row)}
          </details>
        )}
      </div>
    </>
  );
}
