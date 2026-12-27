"use client";

import { Button } from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import styles from "./reader.module.css";

export function ReaderBody({
  children,
  hasCode,
}: {
  children: ReactNode;
  hasCode: boolean;
}) {
  const [wrap, setWrap] = useState(true);
  return (
    <article className={styles.article} data-wrap={wrap}>
      {hasCode && (
        <div className={styles.codeControls}>
          <Button size="sm" variant="ghost" onClick={() => setWrap(!wrap)}>
            {wrap ? "Turn off code wrap" : "Wrap code"}
          </Button>
        </div>
      )}
      {children}
    </article>
  );
}
