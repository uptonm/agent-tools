"use client";

import {
  Avatar,
  Button,
  DropdownMenu,
  Icon,
  InlineCode,
} from "@agent-tools/design-kit";
import { useClerk, useUser } from "@clerk/nextjs";
import { Mark } from "../design/mark";
import styles from "./account-actions.module.css";
import { NOTIFICATIONS } from "./modules";

function useAccount() {
  const { openUserProfile, signOut } = useClerk();
  return {
    manage: () => {
      // Clerk derives additional shades from the resolved kit colors.
      const theme = getComputedStyle(document.documentElement);
      const token = (name: string) => theme.getPropertyValue(name).trim();
      openUserProfile({
        appearance: {
          variables: {
            colorBackground: token("--bg-base"),
            colorForeground: token("--text"),
            colorMuted: token("--bg-panel"),
            colorMutedForeground: token("--text-muted"),
            colorNeutral: token("--text-strong"),
            colorPrimary: token("--accent"),
            colorPrimaryForeground: token("--on-accent"),
            colorInput: token("--bg-panel"),
            colorInputForeground: token("--text"),
            colorBorder: token("--border-strong"),
            colorDanger: token("--danger"),
            colorRing: token("--focus"),
            fontFamily: token("--font-sans"),
            spacing: token("--space-12"),
            borderRadius: token("--radius-8"),
          },
          elements: {
            navbar: styles.navigation,
            navbarButton: styles.destination,
            navbarButton__active: styles.current,
            pageScrollBox: styles.content,
            profileSection: styles.section,
            profileSectionItem: styles.item,
            profileSectionTitleText: styles.label,
            headerTitle: styles.title,
          },
        },
      });
    },
    leave: () => signOut({ redirectUrl: "/" }),
  };
}

/** For a menu or a sheet. */
export function useAccountItems(
  hasNotifications: boolean,
  navigate: (href: string) => void,
) {
  const { manage, leave } = useAccount();
  const { icon, label, path } = NOTIFICATIONS;
  return [
    ...(hasNotifications
      ? [{ icon, label, onSelect: () => navigate(path) }]
      : []),
    { icon: "user", label: "Manage account", onSelect: () => void manage() },
    { icon: "log-out", label: "Sign out", onSelect: () => void leave() },
  ];
}

/** The kit's own menu has initials where our icon belongs. */
export function AccountMenu({
  hasNotifications,
  navigate,
}: {
  hasNotifications: boolean;
  navigate: (href: string) => void;
}) {
  const { user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  const items = useAccountItems(hasNotifications, navigate);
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

/** For someone whose account isn't theirs to manage. */
export function SignOutButton() {
  const { leave } = useAccount();
  return (
    <Button variant="primary" size="touch" block onClick={leave}>
      Sign out
    </Button>
  );
}

/** The same on a page that has no menu. */
export function AccountButtons() {
  const { manage } = useAccount();
  return (
    <>
      <SignOutButton />
      <Button variant="raised" size="touch" block onClick={manage}>
        Manage account
      </Button>
    </>
  );
}

/** Clerk's script knows it, a moment after the page is there. */
export function AccountEmail() {
  const { user } = useUser();
  return user?.primaryEmailAddress?.emailAddress ?? "the owner";
}

/** The same for an account that may have no address. That one, and a page without a script, has its ID. */
export function SignedInAs({ id }: { id: string }) {
  const { isLoaded, user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  const sentence = (
    <> You are signed in as {email ?? <InlineCode>{id}</InlineCode>}.</>
  );
  return isLoaded ? sentence : <noscript>{sentence}</noscript>;
}

/** For the foot of a card. Without a way to another account: only the owner sees such a page. */
export function AccountInUse() {
  const { user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  return (
    <>
      {email && <Avatar name={email} size={20} />}
      <span className="ls-grow ls-trunc">
        <AccountEmail />
      </span>
    </>
  );
}
