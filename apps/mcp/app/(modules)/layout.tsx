import type { ReactNode } from "react";
import { Frame } from "../../frame/frame";
import { pushKeys } from "../../notify/keys";
import { BackAgain } from "./back-again";

/** Doesn't check who is asking: every page does that itself. */
export default function ModulesLayout({ children }: { children: ReactNode }) {
  return (
    <Frame hasNotifications={pushKeys() !== undefined}>
      <BackAgain />
      {children}
    </Frame>
  );
}
