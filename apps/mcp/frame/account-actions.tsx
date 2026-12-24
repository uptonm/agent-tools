"use client";

import { Button, DropdownMenu, Icon } from "@agent-tools/design-kit";
import { useClerk, useUser } from "@clerk/nextjs";
import { Mark } from "../design/mark";

function useAccount() {
  const { openUserProfile, signOut } = useClerk();
  return {
    manage: () => openUserProfile(),
    leave: () => signOut({ redirectUrl: "/" }),
  };
}

/** For a menu or a sheet. */
export function useAccountItems() {
  const { manage, leave } = useAccount();
  return [
    { icon: "user", label: "Manage account", onSelect: () => void manage() },
    { icon: "log-out", label: "Sign out", onSelect: () => void leave() },
  ];
}

/** The kit's own menu has initials where our icon belongs. */
export function AccountMenu() {
  const { user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  const items = useAccountItems();
  return (
    <DropdownMenu
      width={248}
      // Clerk's script tells whose account it is, a moment after the page.
      items={email ? [{ heading: email }, ...items] : items}
      trigger={
        <button type="button" className="ls-reset ls-ws">
          <Mark size={20} />
          <span className="ls-trunc">Agent Tools</span>
          <Icon name="chevron-down" size={12} color="text-muted" />
          <span className="ls-sr">, account</span>
        </button>
      }
    />
  );
}

/** The same on a page that has no menu. */
export function AccountButtons() {
  const { manage, leave } = useAccount();
  return (
    <>
      <Button variant="primary" size="touch" block onClick={leave}>
        Sign out
      </Button>
      <Button variant="raised" size="touch" block onClick={manage}>
        Manage account
      </Button>
    </>
  );
}
