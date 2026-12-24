"use client";

import { Button } from "@agent-tools/design-kit";
import { useEffect } from "react";
import { LonePage } from "../../design/lone-page";

/**
 * In a window that the service opened, only the service can finish and close it.
 * It may undo the installation when the window closes before that. In a tab of
 * the user's own, the service has nothing left to show.
 */
export function GoOn({
  label,
  page,
  next,
}: {
  label: string;
  page: string;
  next: string;
}) {
  useEffect(() => {
    location.replace(window.opener ? next : page);
  }, [page, next]);
  return (
    <LonePage
      title={`${label} is connected`}
      description={
        <span role="status">Leave this open. It goes on by itself.</span>
      }
    >
      <Button href={next} size="touch" block>
        {`Go on to ${label}`}
      </Button>
    </LonePage>
  );
}
