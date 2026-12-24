"use client";

import { Button } from "@agent-tools/design-kit";
import { LonePage } from "../../design/lone-page";

/** An answer may have been saved before it broke, so this doesn't say that nothing was connected. */
export default function DeviceError() {
  return (
    <LonePage
      icon="ban"
      tone="danger"
      title="This doesn't work right now"
      description="Look at your terminal: it says whether the machine is connected."
    >
      <Button href="/device" variant="primary" size="touch" block>
        Try again
      </Button>
    </LonePage>
  );
}
