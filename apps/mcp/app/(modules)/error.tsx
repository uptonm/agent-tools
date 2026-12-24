"use client";

import { Button, ErrorState } from "@agent-tools/design-kit";
import { PageHeader } from "../../design/page-header";

/** For a page that broke. The navigation stays. What went wrong is only in the server's log. */
export default function PageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <>
      <PageHeader title="Something went wrong" />
      <ErrorState
        page
        title="This page didn't load"
        actions={
          <Button icon="refresh" className="main-action" onClick={reset}>
            Try again
          </Button>
        }
      >
        Your agents and connectors aren't affected by that.
        {error.digest && ` In the server's log, it's error ${error.digest}.`}
      </ErrorState>
    </>
  );
}
