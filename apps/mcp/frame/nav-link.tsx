"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Whether one of these paths, or a page below it, is open. */
export function useIsOpen(paths: readonly string[]): boolean {
  const current = usePathname();
  return paths.some(
    (path) => current === path || current.startsWith(`${path}/`),
  );
}

export function NavLink({
  path,
  className,
  children,
}: {
  path: string;
  className: string | undefined;
  children: ReactNode;
}) {
  const isOpen = useIsOpen([path]);
  return (
    <Link
      href={path}
      className={className}
      aria-current={isOpen ? "page" : undefined}
      // The frame stays when the page changes, and so would a menu.
      onClick={({ currentTarget }) =>
        currentTarget.closest<HTMLElement>("[popover]")?.hidePopover()
      }
    >
      {children}
    </Link>
  );
}
