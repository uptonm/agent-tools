import type { ReactNode } from "react";
import { Page } from "../../../design/page";
import styles from "./setup.module.css";

/** Keep review and setup forms on the same surface at a readable width. */
export function SetupPage({ children }: { children: ReactNode }) {
  return (
    <Page>
      <div data-flat-workspace className={styles.setup}>
        {children}
      </div>
    </Page>
  );
}
