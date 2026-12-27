"use client";

import { Button, CountBadge, Icon } from "@agent-tools/design-kit";
import { type ReactNode, useId, useState } from "react";
import styles from "./task-controls.module.css";

/** On wide screens the same content always occupies its own panel. */
export function NowDisclosure({
  initial,
  running,
  paused,
  waiting,
  partial,
  children,
}: {
  initial: boolean;
  running: number;
  paused: boolean;
  waiting: number;
  partial: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initial);
  const id = useId();
  return (
    <>
      <Button
        className={styles.disclosure}
        variant="ghost"
        aria-controls={id}
        aria-expanded={open}
        aria-label={
          waiting
            ? `Now ${waiting} ${partial ? "known waiting" : "waiting"}`
            : "Now"
        }
        onClick={() => setOpen(!open)}
      >
        <Icon name={open ? "chevron-down" : "chevron-right"} size={16} />
        Now
        {waiting > 0 && (
          <CountBadge count={waiting} max={waiting} tone="accent" />
        )}
        <span className={styles.waiting}>
          {waiting
            ? "waiting"
            : partial
              ? "Status unavailable"
              : "Nothing waiting"}
          {running > 0 && ` · ${running} active`}
          {paused && " · Paused"}
        </span>
      </Button>
      <div id={id} className={styles.nowBody} data-expanded={open}>
        {children}
      </div>
    </>
  );
}
