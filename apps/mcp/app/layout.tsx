import "../auth/secret-key";

import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "../design/base.css";
import { fontVariables } from "../design/fonts";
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
    <html lang="en" data-theme="dark" className={fontVariables}>
      <body>
        <ClerkProvider>{children}</ClerkProvider>
      </body>
    </html>
  );
}
