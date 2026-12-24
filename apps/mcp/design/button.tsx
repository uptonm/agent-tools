import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import styles from "./button.module.css";
import { Icon, type IconName } from "./icon";

interface Look {
  /** `primary` is for the one main action of a page. */
  look?: "plain" | "primary" | "danger" | "quiet";
  /** On a phone, `sm` and `md` are as large as `lg`. `bar` is for the bar at the top of a page. */
  size?: "bar" | "sm" | "md" | "lg" | "touch";
  icon?: IconName | undefined;
  iconEnd?: IconName | undefined;
  /** For where it goes. */
  className?: string | undefined;
}

const SMALL = new Set<Look["size"]>(["bar", "sm"]);

function classOf({ look = "plain", size = "md", className }: Look): string {
  const looks = {
    plain: undefined,
    primary: styles.primary,
    danger: styles.danger,
    quiet: styles.quiet,
  };
  const sizes = {
    bar: `${styles.sm} ${styles.bar}`,
    sm: styles.sm,
    md: styles.md,
    lg: styles.lg,
    touch: styles.touch,
  };
  return [styles.button, sizes[size], looks[look], className]
    .filter(Boolean)
    .join(" ");
}

function Content({
  icon,
  iconEnd,
  size,
  children,
}: Look & { children: ReactNode }) {
  const pixels = SMALL.has(size) ? 14 : 16;
  return (
    <>
      {icon && <Icon name={icon} size={pixels} />}
      {children}
      {iconEnd && <Icon name={iconEnd} size={14} />}
    </>
  );
}

type ButtonProps = Look & Omit<ComponentProps<"button">, "className">;

/** Sends the form it's in, unless `type` says otherwise. */
export function Button({
  look,
  size,
  icon,
  iconEnd,
  className,
  children,
  type = "submit",
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={classOf({ look, size, className })}
    >
      <Content icon={icon} iconEnd={iconEnd} size={size}>
        {children}
      </Content>
    </button>
  );
}

/** A link that looks like a button, for going somewhere. */
export function ButtonLink({
  look,
  size,
  icon,
  iconEnd,
  className,
  children,
  ...rest
}: Look & Omit<ComponentProps<typeof Link>, "className">) {
  return (
    <Link {...rest} className={classOf({ look, size, className })}>
      <Content icon={icon} iconEnd={iconEnd} size={size}>
        {children}
      </Content>
    </Link>
  );
}
