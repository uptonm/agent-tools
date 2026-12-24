"use client";

import { type PointerEvent, type ReactNode, useRef } from "react";
import { Icon } from "./icon";
import styles from "./sheet.module.css";

/** Dragged this far, or this fast, it closes. */
const FAR_PX = 120;
const FAST_PX_PER_MS = 0.5;

/**
 * Comes up from the bottom of a phone. Opens with a button whose
 * `popoverTarget` is the `id`. A tap beside it, Escape, or a pull down closes it.
 */
export function Sheet({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; at: number }>(null);

  function moveTo(pixels: number) {
    const { current } = sheet;
    if (!current) return;
    current.toggleAttribute("data-dragged", pixels > 0);
    current.style.setProperty("--dragged", `${pixels}px`);
  }
  const pulled = (event: PointerEvent) =>
    start.current ? Math.max(0, event.clientY - start.current.y) : 0;

  function grab(event: PointerEvent<HTMLDivElement>) {
    if (event.target instanceof Element && event.target.closest("button")) {
      return;
    }
    start.current = { y: event.clientY, at: event.timeStamp };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function letGo(event: PointerEvent) {
    if (!start.current) return;
    const pixels = pulled(event);
    const speed = pixels / Math.max(1, event.timeStamp - start.current.at);
    start.current = null;
    moveTo(0);
    if (pixels > FAR_PX || (pixels > 24 && speed > FAST_PX_PER_MS)) {
      sheet.current?.hidePopover();
    }
  }

  const titleId = `${id}-title`;
  return (
    <div
      ref={sheet}
      id={id}
      popover="auto"
      role="dialog"
      tabIndex={-1}
      // So that a screen reader says what opened. Closing gives the focus back.
      onToggle={({ newState }) => {
        if (newState === "open") sheet.current?.focus();
      }}
      aria-labelledby={titleId}
      className={styles.sheet}
    >
      <div
        className={styles.top}
        onPointerDown={grab}
        onPointerMove={(event) => start.current && moveTo(pulled(event))}
        onPointerUp={letGo}
        onPointerCancel={letGo}
      >
        <span className={styles.handle} />
        <div className={styles.head}>
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className={styles.close}
            popoverTarget={id}
            popoverTargetAction="hide"
            aria-label="Close"
          >
            <Icon name="x" />
          </button>
        </div>
      </div>
      <div className={styles.body}>{children}</div>
    </div>
  );
}

/** Items of a sheet that belong together. */
export function SheetGroup({ children }: { children: ReactNode }) {
  return <div className={styles.group}>{children}</div>;
}

/** The look of one item, for whatever it is: a link or a button. */
export const sheetItem = styles.item;
