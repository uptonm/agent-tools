import "../auth/secret-key";

import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@agent-tools/design-kit/kit.css";
import "../design/base.css";
import "./clerk.css";

export const metadata: Metadata = {
  title: { default: "Agent Tools", template: "%s · Agent Tools" },
};

export const viewport: Viewport = {
  // A browser can't read --bg-base here.
  themeColor: "#121213",
  // The tab bar and the header leave room for the notch themselves.
  viewportFit: "cover",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body>
        <ClerkProvider>{children}</ClerkProvider>
      </body>
    </html>
  );
}
