"use client";

import { AppShell, CountBadge, Sidebar } from "@agent-tools/design-kit";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, use } from "react";
import { AccountMenu } from "./account-actions";
import { COUNTED, MODULES, SECTIONS } from "./modules";
import styles from "./shell.module.css";
import { TabBar } from "./tab-bar";
import { useFastLinks } from "./use-fast-links";

const CONTENT = "content";

/** The kit's frame: a sidebar on a desktop, a tab bar on a phone. */
export function Shell({
  waiting,
  children,
}: {
  /** How many requests wait. The page doesn't wait for it. */
  waiting: Promise<number>;
  children: ReactNode;
}) {
  useFastLinks();
  const path = usePathname();
  const open = MODULES.find(
    (module) => path === module.path || path.startsWith(`${module.path}/`),
  );
  const count = (tone?: "accent") => (
    <Suspense>
      <Count waiting={waiting} tone={tone} />
    </Suspense>
  );
  return (
    <div className={styles.shell}>
      <a href={`#${CONTENT}`} className={styles.skip}>
        Skip to content
      </a>
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            account={<AccountMenu />}
            active={open?.path}
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: modules.map((module) => ({
                id: module.path,
                href: module.path,
                icon: module.icon,
                label: module.label,
                trail: module === COUNTED && count(),
              })),
            }))}
          />
        }
      >
        <div id={CONTENT} tabIndex={-1} className={styles.content}>
          {children}
        </div>
      </AppShell>
      <TabBar open={open} count={count("accent")} />
    </div>
  );
}

function Count({
  waiting,
  tone,
}: {
  waiting: Promise<number>;
  tone: "accent" | undefined;
}) {
  const count = use(waiting);
  return count > 0 && <CountBadge count={count} tone={tone} label="waiting" />;
}
