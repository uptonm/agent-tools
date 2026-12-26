import type { ReactNode } from "react";
import { requireOwner } from "../../auth/clerk";
import { Frame } from "../../frame/frame";
import { pushKeys } from "../../notify/keys";
import { BackAgain } from "./back-again";

/** Checks who can see the frame. Pages also check because the router reuses the layout. */
export default async function ModulesLayout({
  children,
}: {
  children: ReactNode;
}) {
  const userId = await requireOwner();
  return (
    <Frame userId={userId} hasNotifications={pushKeys() !== undefined}>
      <BackAgain />
      {children}
    </Frame>
  );
}
