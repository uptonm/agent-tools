"use client";

import { Icon } from "../design/icon";
import { MORE } from "./modules";
import { useIsOpen } from "./nav-link";

/** Opens the sheet with the other modules, and is marked while one of them is open. */
export function MoreTab({
  sheet,
  className,
}: {
  sheet: string;
  className: string | undefined;
}) {
  const isOpen = useIsOpen(MORE.map(({ path }) => path));
  return (
    <button
      type="button"
      className={className}
      popoverTarget={sheet}
      aria-current={isOpen ? "true" : undefined}
    >
      <Icon name="more" size={20} />
      More
    </button>
  );
}
