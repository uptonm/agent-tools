"use client";

import {
  AppShell,
  Banner,
  Button,
  CountBadge,
  Sidebar,
} from "@agent-tools/design-kit";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, use, useRef } from "react";
import { LoadingPage } from "../design/page-skeleton";
import { AccountMenu } from "./account-actions";
import { FreshnessNotice, Live, useFreshness } from "./freshness";
import { AGENTS, COUNTED, MODULES, NOTIFICATIONS, SECTIONS } from "./modules";
import { PullToRefresh, type RefreshControl } from "./pull-to-refresh-view";
import styles from "./shell.module.css";
import { TabBar } from "./tab-bar";
import { useFastLinks } from "./use-fast-links";

const CONTENT = "content";

/** The kit's frame: a sidebar on a desktop, a tab bar on a phone. */
export function Shell({
  waiting,
  isPaused,
  hasNotifications,
  children,
}: {
  /** How many requests wait. */
  waiting: Promise<number>;
  /** Whether the owner paused all agents. */
  isPaused: Promise<boolean>;
  /** Without them, nothing leads to their page. */
  hasNotifications: boolean;
  children: ReactNode;
}) {
  const { navigate, opening } = useFastLinks();
  const path = usePathname();
  const live = useFreshness({ appBadge: hasNotifications });
  const pull = useRef<RefreshControl>(null);
  const open = [...MODULES, NOTIFICATIONS].find(
    (module) => path === module.path || path.startsWith(`${module.path}/`),
  );
  const count = (tone?: "accent") => (
    <Suspense>
      {live.count === undefined ? (
        <Count waiting={waiting} tone={tone} />
      ) : (
        live.count > 0 && (
          <CountBadge count={live.count} tone={tone} label="waiting" />
        )
      )}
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
            account={
              <AccountMenu
                hasNotifications={hasNotifications}
                navigate={navigate}
              />
            }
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
        <PullToRefresh ref={pull} onRefresh={live.refresh}>
          <div id={CONTENT} tabIndex={-1} className={styles.content}>
            {/* That page says it itself, with the button to resume. */}
            {path !== AGENTS.path && (
              <Suspense>
                <PausedStrip isPaused={isPaused} current={live.paused} />
              </Suspense>
            )}
            {opening && <LoadingPage title={opening.label} />}
            <div className={styles.page} hidden={opening !== undefined}>
              <Live value={live.controls}>{children}</Live>
            </div>
          </div>
        </PullToRefresh>
      </AppShell>
      <FreshnessNotice live={live} refresh={() => pull.current?.refresh()} />
      <TabBar
        open={open}
        count={count("accent")}
        hasNotifications={hasNotifications}
        navigate={navigate}
      />
    </div>
  );
}

function PausedStrip({
  isPaused,
  current,
}: {
  isPaused: Promise<boolean>;
  current?: boolean;
}) {
  const initial = use(isPaused);
  return (
    (current ?? initial) && (
      <div className={styles.strip}>
        <Banner
          tone="warning"
          actions={
            <Button size="sm" href={AGENTS.path}>
              Go to Agents
            </Button>
          }
        >
          Agents and queue are paused.
        </Banner>
      </div>
    )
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
