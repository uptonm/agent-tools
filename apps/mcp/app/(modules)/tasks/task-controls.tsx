import { Button, CountBadge } from "@agent-tools/design-kit";
import styles from "./task-controls.module.css";

export function TaskTab({
  href,
  current,
  children,
  count,
  countLabel,
  attention,
}: {
  href: string;
  current: boolean;
  children: string;
  count?: number;
  countLabel?: string;
  attention?: boolean;
}) {
  return (
    <Button
      href={href}
      aria-current={current ? "page" : undefined}
      aria-label={
        count === undefined
          ? undefined
          : `${children} ${count}${countLabel ? ` ${countLabel}` : ""}`
      }
      variant="ghost"
      className={styles.segment}
    >
      {children}
      {count !== undefined && (
        <CountBadge
          count={count}
          max={count}
          tone={attention ? "accent" : undefined}
        />
      )}
    </Button>
  );
}
