"use client";

import { Button, Dialog } from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import { useIsPhone } from "../../../design/use-is-phone";
import { SearchShortcut } from "../guided-search";
import styles from "./settings/settings.module.css";
import controls from "./task-controls.module.css";

export function QueueShortcut({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const isPhone = useIsPhone();
  const close = () => setOpen(false);

  return (
    <>
      <SearchShortcut noun="task" />
      <Button
        size="sm"
        icon="settings"
        variant="ghost"
        className={`${styles.phoneShortcut} ${controls.shortcut}`}
        href="/tasks/settings"
      >
        Queue settings
      </Button>
      <Button
        size="sm"
        icon="settings"
        variant="ghost"
        className={`${styles.desktopShortcut} ${controls.shortcut}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Queue settings
      </Button>
      {open && !isPhone && (
        <Dialog
          open
          title="Queue settings"
          onClose={close}
          size="lg"
          footer={
            <Button size="sm" variant="primary" onClick={close}>
              Done
            </Button>
          }
        >
          {children}
        </Dialog>
      )}
    </>
  );
}
