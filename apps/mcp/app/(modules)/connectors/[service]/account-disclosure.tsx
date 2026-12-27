"use client";

import { Button, Icon } from "@agent-tools/design-kit";
import { type ReactNode, useId, useState } from "react";
import styles from "./account.module.css";

/** The same account controls stay mounted when the side panel moves inline. */
export function AccountDisclosure({
  location,
  lastSuccess,
  children,
}: {
  location: string;
  lastSuccess: string | undefined;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return (
    <div className={styles.panel}>
      <Button
        variant="ghost"
        aria-controls={id}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        Account
        <span className={styles.summary}>
          {lastSuccess
            ? `Last success ${lastSuccess}`
            : `${location} connector`}
        </span>
        <Icon name={expanded ? "chevron-down" : "chevron-right"} size={14} />
      </Button>
      <div id={id} className={styles.content} data-expanded={expanded}>
        {children}
      </div>
    </div>
  );
}
