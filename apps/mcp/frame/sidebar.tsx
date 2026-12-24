import { Icon } from "../design/icon";
import { Mark } from "../design/mark";
import { AccountActions, AccountEmail } from "./account-actions";
import { type Module, SECTIONS } from "./modules";
import { NavLink } from "./nav-link";
import styles from "./sidebar.module.css";
import { WaitingCount } from "./waiting-count";

const MENU = "account-menu";

function AccountMenu() {
  return (
    <>
      <button type="button" className={styles.account} popoverTarget={MENU}>
        <Mark size={20} />
        Agent Tools
        <Icon name="chevron-down" size={12} className={styles.chevron} />
        <span className="visually-hidden">, account</span>
      </button>
      <div id={MENU} popover="auto" className={styles.menu}>
        <AccountEmail className={styles.email} />
        <AccountActions within={MENU} className={styles.menuItem} />
      </div>
    </>
  );
}

function Modules({ modules }: { modules: readonly Module[] }) {
  return (
    <ul className={styles.list}>
      {modules.map((module) => (
        <li key={module.path}>
          <NavLink path={module.path} className={styles.item}>
            <Icon name={module.icon} size={14} />
            {module.label}
            <WaitingCount module={module} />
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

/** The navigation on a desktop. */
export function Sidebar() {
  return (
    <div className={styles.sidebar}>
      <div className={styles.top}>
        <AccountMenu />
      </div>
      <nav aria-label="Main" className={styles.scroll}>
        {SECTIONS.map(({ title, modules }) =>
          title ? (
            <details key={title} className={styles.section} open>
              <summary className={styles.title}>
                {title}
                <Icon name="chevron-down" size={12} />
              </summary>
              <Modules modules={modules} />
            </details>
          ) : (
            <Modules key="top" modules={modules} />
          ),
        )}
      </nav>
    </div>
  );
}
