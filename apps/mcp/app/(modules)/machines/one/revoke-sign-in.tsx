"use client";

import { Button } from "@agent-tools/design-kit";
import { useState } from "react";
import { Over } from "../../../../design/over";
import { SubmitButton } from "../../../../design/submit-button";
import { revoke } from "../actions";

export function RevokeSignIn({
  id,
  since,
  isHomeConnection,
}: {
  id: string;
  since: string;
  isHomeConnection: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const signIn = isHomeConnection
    ? "Home Connection’s sign-in"
    : "your sign-in";
  return (
    <form action={revoke}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton
        size="sm"
        variant="danger"
        aria-haspopup="dialog"
        aria-label={`Revoke ${signIn}. ${since}`}
        onClick={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
      >
        Revoke
      </SubmitButton>
      {open && (
        <Over
          title={`Revoke ${signIn}?`}
          description={
            isHomeConnection
              ? "Home Connection will stop working from its next call."
              : "This signs you out on this machine from its next call."
          }
          onClose={close}
          buttons={
            <>
              <Button size="lg" onClick={close}>
                Cancel
              </Button>
              <SubmitButton
                size="lg"
                variant="danger-solid"
                working="Revoking…"
              >
                Revoke access
              </SubmitButton>
            </>
          }
        >
          {since}
        </Over>
      )}
    </form>
  );
}
