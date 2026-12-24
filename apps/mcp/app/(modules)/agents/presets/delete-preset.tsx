"use client";

import { Button } from "@agent-tools/design-kit";
import { useState } from "react";
import { Over } from "../../../../design/over";
import { SubmitButton } from "../../../../design/submit-button";
import { removePreset } from "./actions";

/** Asks once more first, because nothing brings it back. */
export function DeletePreset({
  id,
  name,
  isLast,
}: {
  id: string;
  name: string;
  isLast: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <Button
        size="sm"
        variant="danger"
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        Delete
      </Button>
      {isOpen && (
        <form action={removePreset}>
          <input type="hidden" name="id" value={id} />
          <Over
            title={`Delete ${name}?`}
            description={
              isLast
                ? "It's your last preset. A new agent then starts with everything off, until you make a preset or bring back the four. Agents you already allowed keep their settings."
                : "Agents you already allowed keep their settings. You can't undo this."
            }
            onClose={close}
            buttons={
              <>
                <Button size="lg" onClick={close}>
                  Keep it
                </Button>
                <SubmitButton
                  size="lg"
                  variant="danger-solid"
                  working="Deleting…"
                >
                  Delete preset
                </SubmitButton>
              </>
            }
          />
        </form>
      )}
    </>
  );
}
