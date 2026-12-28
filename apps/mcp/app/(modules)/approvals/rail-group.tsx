"use client";

import { Button } from "@agent-tools/design-kit";
import { type ReactNode, useId, useState } from "react";
import { TaskSessionLink } from "../../task-session-link";
import styles from "./inbox.module.css";

export function RailGroup({
  title,
  rows,
  sessions,
  selected,
  limit,
  waiting,
  note,
}: {
  title: string;
  rows: { id: string; content: ReactNode }[];
  sessions?: ReadonlyMap<string, string | null>;
  selected?: string | undefined;
  limit: number;
  waiting?: boolean;
  note?: string;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const preview = rows.slice(0, limit);
  const chosen = rows.find((row) => row.id === selected);
  if (chosen && !preview.includes(chosen)) preview.splice(-1, 1, chosen);
  return (
    <section aria-labelledby={id} className={styles.group}>
      <h3 id={id} className={waiting ? styles.waiting : undefined}>
        {title} <span>{note ?? rows.length}</span>
      </h3>
      <div id={`${id}-rows`}>
        {rows.map((row) => {
          const href = sessions?.get(row.id);
          return (
            <div key={row.id} hidden={!expanded && !preview.includes(row)}>
              {row.content}
              {href !== undefined && (
                <div className={styles.rowSession}>
                  <TaskSessionLink href={href} />
                </div>
              )}
            </div>
          );
        })}
        {rows.length === 0 && (
          <p className={styles.none}>Nothing is waiting for you.</p>
        )}
      </div>
      {rows.length > limit && (
        <div className={styles.more}>
          <Button
            variant="ghost"
            size="sm"
            icon={expanded ? "chevron-up" : "chevron-down"}
            aria-expanded={expanded}
            aria-controls={`${id}-rows`}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "Show fewer" : `Show ${rows.length - limit} more`}
          </Button>
        </div>
      )}
    </section>
  );
}
