import "../auth/secret-key";

import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@agent-tools/design-kit/kit.css";
import "../design/base.css";
import "./clerk.css";

const NAME = "Agent Tools";
const description = "One set of tools for every agent.";

// The icons, the manifest and the picture for a shared link are files in this folder.
export const metadata: Metadata = {
  title: { default: NAME, template: `%s · ${NAME}` },
  description,
  // Otherwise an iPhone turns a number that an agent wrote into something to tap.
  formatDetection: {
    telephone: false,
    date: false,
    address: false,
    email: false,
    url: false,
  },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent" },
  // Next emits the unprefixed capability tag. Also send Safari's legacy tag.
  other: { "apple-mobile-web-app-capable": "yes" },
  openGraph: { type: "website", siteName: NAME, title: NAME, description },
};

export const viewport: Viewport = {
  // A browser can't read --bg-base here.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f9f9fa" },
    { media: "(prefers-color-scheme: dark)", color: "#121213" },
  ],
  colorScheme: "light dark",
  // The tab bar and the header leave room for the notch themselves.
  viewportFit: "cover",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="system">
      <body>
        <ClerkProvider>{children}</ClerkProvider>
      </body>
    </html>
  );
}
