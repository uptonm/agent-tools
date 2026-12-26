import { headers } from "next/headers";
import { type ReactNode, Suspense } from "react";

/** The frame already shows feedback during a client navigation. Let the page
 * replace it in one render so a second fallback cannot delay revealing it. */
export async function StreamOnOpen({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  if ((await headers()).get("rsc") === "1") return children;
  return <Suspense fallback={fallback}>{children}</Suspense>;
}
