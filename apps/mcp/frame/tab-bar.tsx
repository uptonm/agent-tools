"use client";

import { BottomSheet, Icon } from "@agent-tools/design-kit";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useAccountItems } from "./account-actions";
import { MORE, type Module, TABS } from "./modules";
import styles from "./tab-bar.module.css";

/**
 * The navigation on a phone. The kit's BottomTabBar only has buttons, which do
 * nothing before the script is there. This one has links, until the kit does.
 */
export function TabBar({
  open,
  countOn,
  hasNotifications,
}: {
  /** The module on the page. */
  open: Module | undefined;
  /** The number on a module, if it has one. */
  countOn: (module: Module) => ReactNode;
  hasNotifications: boolean;
}) {
  const router = useRouter();
  const accountItems = useAccountItems(hasNotifications);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const isMore = open !== undefined && !TABS.includes(open);
  return (
    <div className={styles.bar}>
      <nav aria-label="Main" className="ls-tabbar">
        {TABS.map((module) => (
          <a
            key={module.path}
            href={module.path}
            className={styles.tab}
            aria-current={module === open ? "page" : undefined}
          >
            <Icon name={module.icon} size={20} />
            {module.label}
            {countOn(module)}
          </a>
        ))}
        <button
          type="button"
          className={`ls-reset ${styles.tab}`}
          aria-current={isMore ? "true" : undefined}
          aria-haspopup="dialog"
          onClick={() => setIsMoreOpen(true)}
        >
          <Icon name="more" size={20} />
          More
        </button>
      </nav>
      <BottomSheet
        open={isMoreOpen}
        onClose={() => setIsMoreOpen(false)}
        title="More"
        items={[
          ...MORE.map(({ path, icon, label }) => ({
            icon,
            label,
            onSelect: () => router.push(path),
          })),
          "sep",
          ...accountItems,
        ]}
      />
    </div>
  );
}
