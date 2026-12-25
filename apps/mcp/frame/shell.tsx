"use client";

import {
  AppShell,
  Banner,
  Button,
  CountBadge,
  Sidebar,
} from "@agent-tools/design-kit";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, use, useCallback, useState } from "react";
import { AccountMenu } from "./account-actions";
import { SaysCount } from "./counted-here";
import {
  AGENTS,
  MODULES,
  type Module,
  NOTIFICATIONS,
  SECTIONS,
} from "./modules";
import styles from "./shell.module.css";
import { TabBar } from "./tab-bar";
import { useFastLinks } from "./use-fast-links";

const CONTENT = "content";

/** The kit's frame: a sidebar on a desktop, a tab bar on a phone. */
export function Shell({
  waiting,
  cantMove,
  isPaused,
  hasNotifications,
  children,
}: {
  /** How many requests wait. */
  waiting: Promise<number>;
  /** How many tasks can't move on their own. Undefined when there's no number. */
  cantMove: Promise<number | undefined>;
  /** Whether the owner paused all agents. */
  isPaused: Promise<boolean>;
  /** Without them, nothing leads to their page. */
  hasNotifications: boolean;
  children: ReactNode;
}) {
  useFastLinks();
  const path = usePathname();
  const open = [...MODULES, NOTIFICATIONS].find(
    (module) => path === module.path || path.startsWith(`${module.path}/`),
  );
  const counted = { waiting, "can't move": cantMove };
  // A page that counted for itself knows better than what came with the
  // frame, until the frame gets its numbers again.
  const [said, setSaid] = useState<Said>();
  const say = useCallback(
    (path: string, count: number | undefined) =>
      setSaid({ path, count, since: cantMove }),
    [cantMove],
  );
  const countOn = ({ path, counts }: Module, tone?: "accent") => {
    if (!counts) return undefined;
    const isSaid = said?.path === path && said.since === cantMove;
    return (
      <Suspense>
        <Count
          count={isSaid ? said.count : counted[counts]}
          tone={tone}
          label={counts}
        />
      </Suspense>
    );
  };
  return (
    <div className={styles.shell}>
      <a href={`#${CONTENT}`} className={styles.skip}>
        Skip to content
      </a>
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            account={<AccountMenu hasNotifications={hasNotifications} />}
            active={open?.path}
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              items: modules.map((module) => ({
                id: module.path,
                href: module.path,
                icon: module.icon,
                label: module.label,
                trail: countOn(module),
              })),
            }))}
          />
        }
      >
        <div id={CONTENT} tabIndex={-1} className={styles.content}>
          {/* That page says it itself, with the button to resume. */}
          {path !== AGENTS.path && (
            <Suspense>
              <PausedStrip isPaused={isPaused} />
            </Suspense>
          )}
          <SaysCount value={say}>{children}</SaysCount>
        </div>
      </AppShell>
      <TabBar
        open={open}
        countOn={(module) => countOn(module, "accent")}
        hasNotifications={hasNotifications}
      />
    </div>
  );
}

const PausedStrip = ({ isPaused }: { isPaused: Promise<boolean> }) =>
  use(isPaused) && (
    <div className={styles.strip}>
      <Banner
        tone="warning"
        actions={
          <Button size="sm" href={AGENTS.path}>
            Go to Agents
          </Button>
        }
      >
        All agents are paused.
      </Banner>
    </div>
  );

/** What a page said about its own number, and the frame's numbers that it's newer than. */
interface Said {
  readonly path: string;
  readonly count: number | undefined;
  readonly since: Promise<number | undefined>;
}

function Count({
  count,
  tone,
  label,
}: {
  /** A promise from the frame, or what the page itself said. */
  count: Promise<number | undefined> | number | undefined;
  tone: "accent" | undefined;
  label: string;
}) {
  const number = count instanceof Promise ? use(count) : count;
  return (
    number !== undefined &&
    number > 0 && <CountBadge count={number} tone={tone} label={label} />
  );
}
