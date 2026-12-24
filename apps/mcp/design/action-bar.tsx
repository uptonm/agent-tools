import { StickyActionBar } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import styles from "./action-bar.module.css";

/** The kit's bar at the bottom of a long page, with what's chosen and what to do with it. On a phone, it takes the place of the tabs. */
export const ActionBar = ({
  note,
  children,
}: {
  note: ReactNode;
  /** The main button last. */
  children: ReactNode;
}) => (
  <div className={styles.bar} data-action-bar>
    <StickyActionBar note={note}>
      <div className={styles.buttons}>{children}</div>
    </StickyActionBar>
  </div>
);
