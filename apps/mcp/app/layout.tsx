import { ClerkProvider, UserButton } from "@clerk/nextjs";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./app.css";

export const metadata: Metadata = { title: "agent-tools" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ClerkProvider>
          <nav>
            <strong>agent-tools</strong>
            <Link href="/approvals">Approvals</Link>
            <Link href="/connectors">Connectors</Link>
            <Link href="/machines">Machines</Link>
            <Link href="/agents">Agents</Link>
            <Link href="/activity">Activity</Link>
            <UserButton />
          </nav>
          <main>{children}</main>
        </ClerkProvider>
      </body>
    </html>
  );
}
