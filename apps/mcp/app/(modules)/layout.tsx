import type { ReactNode } from "react";
import { Frame } from "../../frame/frame";

/** Doesn't check who is asking: every page does that itself. */
export default function ModulesLayout({ children }: { children: ReactNode }) {
  return <Frame>{children}</Frame>;
}
