"use client";

import { type ReactNode, useEffect, useState } from "react";
import { endJump, isJump } from "../notifications/jump";
import styles from "./request.module.css";

/** Long enough for a thumb that was already on its way. */
const SETTLE_MS = 1_000;

/**
 * The buttons that decide about a request. When its page opened by itself, they
 * take no press for a moment, so that nobody approves what they haven't read.
 */
export function Decision({
  isAlone,
  children,
}: {
  /** Whether the page is about nothing else. On a phone, it then takes the place of the tabs. */
  isAlone: boolean;
  children: ReactNode;
}) {
  const [isSettled, setIsSettled] = useState(() => !isJump());
  useEffect(() => {
    if (isSettled) return;
    endJump();
    const timer = setTimeout(() => setIsSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [isSettled]);
  return (
    <div
      className={styles.decision}
      data-action-bar={isAlone || undefined}
      inert={!isSettled}
    >
      {children}
    </div>
  );
}
