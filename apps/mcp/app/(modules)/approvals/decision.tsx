"use client";

import { type ReactNode, useEffect, useId, useState } from "react";
import { endJump, isJump } from "../notifications/jump";
import styles from "./request.module.css";

/** A notification can open the page while a thumb is already on its way. */
const SETTLE_MS = 1_000;

export function Decision({
  title = "Your choice",
  children,
}: {
  title?: string | undefined;
  children: ReactNode;
}) {
  const heading = useId();
  const [isSettled, setIsSettled] = useState(() => !isJump());
  useEffect(() => {
    if (isSettled) return;
    endJump();
    const timer = setTimeout(() => setIsSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [isSettled]);
  return (
    <section
      className={styles.decision}
      aria-labelledby={heading}
      inert={!isSettled}
    >
      <h2 id={heading}>{title}</h2>
      {children}
    </section>
  );
}
