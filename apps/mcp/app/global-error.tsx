"use client";

import "@agent-tools/design-kit/kit.css";
import { Button } from "@agent-tools/design-kit";
import "../design/base.css";
import { LonePage } from "../design/lone-page";

/** For when even the layout broke, so this brings its own. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en" data-theme="system">
      <body>
        <title>Something went wrong · Agent Tools</title>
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
