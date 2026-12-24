"use client";

import { BottomSheet, Dialog } from "@agent-tools/design-kit";
import { type ReactNode, useSyncExternalStore } from "react";
import styles from "./over.module.css";

const PHONE = "(width <= 768px)";

function onChange(listener: () => void) {
  const query = matchMedia(PHONE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/**
 * What one press asks for more about, on top of the page: the kit's dialog, and
 * its sheet on a phone. Its form is around it, so that the buttons send it.
 */
export function Over({
  title,
  description,
  buttons,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  /** The main one last. */
  buttons: ReactNode;
  onClose: () => void;
  children?: ReactNode;
}) {
  const isPhone = useSyncExternalStore(
    onChange,
    () => matchMedia(PHONE).matches,
    () => false,
  );
  const about = { open: true, title, description, onClose };
  const body = children && <div className={styles.body}>{children}</div>;
  return isPhone ? (
    <BottomSheet
      {...about}
      footer={<div className={styles.buttons}>{buttons}</div>}
    >
      {body}
    </BottomSheet>
  ) : (
    <Dialog {...about} footer={buttons}>
      {body}
    </Dialog>
  );
}
