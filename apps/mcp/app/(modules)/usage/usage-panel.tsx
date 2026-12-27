"use client";

import { Button } from "@agent-tools/design-kit";
import { type ReactNode, useId, useState } from "react";
import styles from "./page.module.css";

/** Keep the report at the top of a phone. This is the same panel that sits
 * beside the report on wide screens, with a single reading and tab order. */
export function UsagePanel({
  children,
  summary,
  warning,
}: {
  children: ReactNode;
  summary: string;
  warning: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        icon={expanded ? "chevron-down" : "chevron-right"}
        className={styles.disclosure}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
      >
        Plans and providers
        <span className={warning ? styles.warningText : styles.muted}>
          {summary}
        </span>
      </Button>
      <div id={id} className={styles.panel} data-expanded={expanded}>
        {children}
      </div>
    </>
  );
}
