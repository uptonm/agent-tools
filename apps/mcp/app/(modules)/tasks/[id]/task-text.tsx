"use client";

import { Button } from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import styles from "./page.module.css";

export function TaskText({
  children,
  hasCode,
}: {
  children: ReactNode;
  hasCode: boolean;
}) {
  const [wrap, setWrap] = useState(true);
  return (
    <div className={styles.taskText} data-wrap={wrap}>
      {children}
      {hasCode && (
        <Button size="sm" onClick={() => setWrap(!wrap)}>
          {wrap ? "Don't wrap lines" : "Wrap lines"}
        </Button>
      )}
    </div>
  );
}
