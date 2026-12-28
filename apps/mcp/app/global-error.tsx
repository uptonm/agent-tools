"use client";

import "@agent-tools/design-kit/kit.css";
import { Button } from "@agent-tools/design-kit";
import "../design/base.css";
import { LonePage } from "../design/lone-page";
import { pageViewport, statusBarStyle } from "./viewport";

/** For when even the layout broke, so this brings its own. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en" data-theme="system">
      <head>
        <title>Something went wrong · Agent Tools</title>
        <meta
          name="viewport"
          content={`width=${pageViewport.width}, initial-scale=${pageViewport.initialScale}, viewport-fit=${pageViewport.viewportFit}`}
        />
        <meta name="color-scheme" content={pageViewport.colorScheme} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content={statusBarStyle}
        />
        {pageViewport.themeColor.map(({ media, color }) => (
          <meta key={media} name="theme-color" media={media} content={color} />
        ))}
      </head>
      <body>
        <LonePage
          refreshable={false}
          icon="alert"
          tone="danger"
          title="Something went wrong"
          description="Agent Tools didn't load. Try again in a moment."
        >
          <Button variant="primary" size="touch" block onClick={reset}>
            Try again
          </Button>
        </LonePage>
      </body>
    </html>
  );
}
