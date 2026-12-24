"use client";

import { BottomSheet, Dialog } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import styles from "./over.module.css";
import { useIsPhone } from "./use-is-phone";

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
  const isPhone = useIsPhone();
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
