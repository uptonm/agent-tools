import type { ReactNode } from "react";
import styles from "./frame.module.css";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";

const CONTENT = "content";

/** What stays around every page: a sidebar on a desktop, a tab bar on a phone. */
export function Frame({ children }: { children: ReactNode }) {
  return (
    <div className={styles.frame}>
      <a href={`#${CONTENT}`} className={styles.skip}>
        Skip to content
      </a>
      <Sidebar />
      <main id={CONTENT} tabIndex={-1} className={styles.page}>
        {children}
      </main>
      <TabBar />
    </div>
  );
}
