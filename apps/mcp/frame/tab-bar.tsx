"use client";

import { BottomSheet, Button, Icon } from "@agent-tools/design-kit";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useAccountItems } from "./account-actions";
import { COUNTED, type Module, NOTIFICATIONS, SECTIONS } from "./modules";
import styles from "./tab-bar.module.css";

export function TabBar({
  open,
  count,
  hasNotifications,
  navigate,
}: {
  /** The module on the page. */
  open: Module | undefined;
  count: ReactNode;
  hasNotifications: boolean;
  navigate: (href: string) => void;
}) {
  const accountItems = useAccountItems(hasNotifications, navigate);
  const [isOpen, setIsOpen] = useState(false);

  const pending = useRef<(() => void) | undefined>(undefined);
  const trigger = useRef<HTMLDivElement>(null);
  const dismiss = useCallback((after?: () => void) => {
    if (!history.state?.navigationSheet) {
      setIsOpen(false);
      after?.();
      return;
    }
    pending.current = after;
    history.back();
  }, []);
  useEffect(() => {
    const phone = matchMedia(
      "(width <= 768px), (width <= 1000px) and (height <= 500px)",
    );
    const sync = () => {
      const showing = !!history.state?.navigationSheet && phone.matches;
      setIsOpen(showing);
      if (showing) return;
      const action = pending.current;
      pending.current = undefined;
      if (action) action();
      else if (isOpen)
        trigger.current
          ?.querySelector("button")
          ?.focus({ preventScroll: true });
    };
    const resized = () => {
      if (!phone.matches && isOpen) dismiss();
    };
    if (history.state?.navigationSheet && phone.matches) setIsOpen(true);
    window.addEventListener("popstate", sync);
    phone.addEventListener("change", resized);
    return () => {
      window.removeEventListener("popstate", sync);
      phone.removeEventListener("change", resized);
    };
  }, [dismiss, isOpen]);
  return (
    <div className={styles.bar} ref={trigger} data-mobile-menu>
      <Button
        variant="ghost"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => {
          if (!history.state?.navigationSheet)
            history.pushState({ navigationSheet: true }, "", location.href);
          setIsOpen(true);
        }}
      >
        <Icon name="menu" size={16} /> Menu {count}
      </Button>
      <BottomSheet title="Navigation" open={isOpen} onClose={() => dismiss()}>
        <nav className={styles.routes} aria-label="Main">
          {SECTIONS.map(({ title, modules }) => (
            <section key={title ?? "Overview"}>
              <h3>{title ?? "Overview"}</h3>
              {modules.map((module) => (
                <a
                  key={module.path}
                  href={module.path}
                  aria-current={module === open ? "page" : undefined}
                  onClick={(event) => {
                    if (
                      event.ctrlKey ||
                      event.metaKey ||
                      event.shiftKey ||
                      event.altKey ||
                      event.button !== 0
                    )
                      return;
                    event.preventDefault();
                    dismiss(() => navigate(module.path));
                  }}
                >
                  <Icon name={module.icon} size={16} />
                  {module.label}
                  {module === COUNTED && count}
                  {module === open && <Icon name="check" size={16} />}
                </a>
              ))}
            </section>
          ))}
          <section>
            <h3>Account</h3>
            {accountItems.map(({ label, icon, onSelect }) => (
              <Button
                variant="ghost"
                key={label}
                icon={icon}
                aria-current={
                  open === NOTIFICATIONS && label === NOTIFICATIONS.label
                    ? "page"
                    : undefined
                }
                onClick={() => dismiss(onSelect)}
              >
                {label}
              </Button>
            ))}
          </section>
        </nav>
      </BottomSheet>
    </div>
  );
}
