import {
  AppShell,
  BottomTabBar,
  CountBadge,
  Icon,
  PageHeader,
  Sidebar,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { SECTIONS, TABS } from "../../../../apps/mcp/frame/modules";
import type { Size } from "./responsive";

const USAGE_PAGE = { path: "/usage", icon: "clock", label: "Usage" };

/** The site's own mark, as the account menu has it. */
const Mark = () => (
  <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
    <path
      fill="#f4f4f6"
      d="M4 0h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4Z"
    />
    <path fill="#0f0f11" d="M4 3h2v5H4ZM10 3h2v4h-2ZM6 10h4v1a2 2 0 0 1-4 0Z" />
  </svg>
);

const Account = () => (
  <button type="button" className="ls-reset ls-ws">
    <Mark />
    <span className="ls-trunc">Agent Tools</span>
    <Icon name="chevron-down" size={12} color="text-muted" />
  </button>
);

/** The site's tabs at the bottom of a phone. */
const Tabbar = ({ waiting }: { waiting: number }) => (
  <BottomTabBar
    active="/tasks"
    items={[
      ...TABS.map(({ path, icon, label }) => ({
        id: path,
        icon,
        label,
        count: path === "/approvals" ? waiting : 0,
      })),
      { id: "more", icon: "menu", label: "More" },
    ]}
  />
);

/** The frame of the real site around a sketch: its sidebar with the same pages, and the bar on top. */
export function Shell({
  waiting,
  actions,
  toolbar,
  under,
  isUncovered,
  corner,
  size,
  trail,
  isOnSettings,
  children,
}: {
  /** How many requests wait in Approvals. */
  waiting: number;
  /** At the end of the bar on top. */
  actions?: ReactNode;
  toolbar?: ReactNode;
  /** A right sidebar that lies under the main card. */
  under?: ReactNode;
  /** Whether the card has moved left off it. */
  isUncovered?: boolean;
  /** Stays at the top right of the window, whatever the card does. */
  corner?: ReactNode;
  /** Given by a sketch that adapts to the window. */
  size?: Size;
  /** A breadcrumb, in place of the title. */
  trail?: ReactNode;
  /** A phone on the settings' page, which hides the page under it. */
  isOnSettings?: boolean;
  children: ReactNode;
}) {
  const classes = [
    "sk-shell",
    isUncovered && "uncovered",
    size && `is-${size}`,
    isOnSettings && "on-settings",
  ];
  return (
    <div className={classes.filter(Boolean).join(" ")}>
      {corner && <div className="sk-corner">{corner}</div>}
      {under && (
        <aside
          className="sk-under"
          aria-label="Queue settings"
          inert={!isUncovered}
        >
          {under}
        </aside>
      )}
      <AppShell
        height="100%"
        sidebar={
          <Sidebar
            account={<Account />}
            active="/tasks"
            sections={SECTIONS.map(({ title, modules }) => ({
              title,
              // Usage is new: its page is being drawn elsewhere.
              items: [...modules, ...(title ? [] : [USAGE_PAGE])].map(({ path, icon, label }) => ({
                id: path,
                icon,
                label,
                trail: path === "/approvals" && waiting > 0 && (
                  <CountBadge count={waiting} label="waiting" />
                ),
              })),
            }))}
          />
        }
        header={
          <PageHeader
            title={trail ? undefined : "Tasks"}
            breadcrumb={trail}
            actions={actions}
          />
        }
        toolbar={toolbar}
      >
        {children}
      </AppShell>
      {size === "phone" && <Tabbar waiting={waiting} />}
    </div>
  );
}

/** The same on a phone: no sidebar, and the site's tabs at the bottom. */
export function PhoneShell({
  waiting,
  actions,
  children,
}: {
  waiting: number;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="sk-shell phone">
      <PageHeader title="Tasks" actions={actions} />
      <div className="sk-phone-scroll">{children}</div>
      <Tabbar waiting={waiting} />
    </div>
  );
}
