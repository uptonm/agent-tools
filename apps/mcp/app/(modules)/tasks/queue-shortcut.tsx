"use client";

import { Button } from "@agent-tools/design-kit";
import styles from "./task-controls.module.css";

/** Scroll the frame alone, so the page header stays in view. */
export function QueueShortcut() {
  return (
    <Button
      size="sm"
      icon="settings"
      variant="ghost"
      className={styles.shortcut}
      onClick={() => {
        const card = document.getElementById("queue-settings");
        const frame = card?.closest(".scroll");
        if (!card || !frame) return;
        const offset =
          card.getBoundingClientRect().top - frame.getBoundingClientRect().top;
        const header =
          Number.parseFloat(getComputedStyle(frame).scrollPaddingTop) || 0;
        frame.scrollTop += offset - header;
        card.focus({ preventScroll: true });
      }}
    >
      Queue settings
    </Button>
  );
}
