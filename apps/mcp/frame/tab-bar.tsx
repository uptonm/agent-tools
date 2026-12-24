import { Icon } from "../design/icon";
import { Sheet, SheetGroup, sheetItem } from "../design/sheet";
import { AccountActions } from "./account-actions";
import { MORE, TABS } from "./modules";
import { MoreTab } from "./more-tab";
import { NavLink } from "./nav-link";
import styles from "./tab-bar.module.css";
import { WaitingCount } from "./waiting-count";

const SHEET = "more";

/** The navigation on a phone. What isn't a tab is under More. */
export function TabBar() {
  return (
    <div className={styles.bar}>
      <nav aria-label="Main" className={styles.tabs}>
        {TABS.map((module) => (
          <NavLink key={module.path} path={module.path} className={styles.tab}>
            <Icon name={module.icon} size={20} />
            {module.label}
            <WaitingCount module={module} />
          </NavLink>
        ))}
        <MoreTab sheet={SHEET} className={styles.tab} />
      </nav>
      <Sheet id={SHEET} title="More">
        <SheetGroup>
          {MORE.map(({ path, icon, label }) => (
            <NavLink key={path} path={path} className={sheetItem}>
              <Icon name={icon} size={20} />
              {label}
            </NavLink>
          ))}
        </SheetGroup>
        <SheetGroup>
          <AccountActions within={SHEET} className={sheetItem} iconSize={20} />
        </SheetGroup>
      </Sheet>
    </div>
  );
}
