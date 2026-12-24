"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import { Icon } from "../design/icon";

/** Whose account this is. Empty until Clerk's script has loaded. */
export function AccountEmail({
  className,
}: {
  className?: string | undefined;
}) {
  const { user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  return email ? <p className={className}>{email}</p> : null;
}

/** `within` is the id of the menu or sheet they are in, if any. That closes first. */
export function AccountActions({
  within,
  className,
  iconSize,
}: {
  within?: string;
  className?: string | undefined;
  iconSize?: number;
}) {
  const { openUserProfile, signOut } = useClerk();
  const item = {
    type: "button",
    className,
    popoverTarget: within,
    popoverTargetAction: "hide",
  } as const;
  return (
    <>
      <button {...item} onClick={() => openUserProfile()}>
        <Icon name="user" size={iconSize} />
        Manage account
      </button>
      <button {...item} onClick={() => signOut({ redirectUrl: "/" })}>
        <Icon name="log-out" size={iconSize} />
        Sign out
      </button>
    </>
  );
}
