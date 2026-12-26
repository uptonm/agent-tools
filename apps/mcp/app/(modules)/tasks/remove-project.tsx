"use client";

import { Button } from "@agent-tools/design-kit";
import { useState } from "react";
import { Over } from "../../../design/over";
import { SubmitButton } from "../../../design/submit-button";

/** Asks first, because the owner's yes to its tasks goes with it. */
export function RemoveProject({
  id,
  name,
  press,
}: {
  id: string;
  name: string;
  press: (form: FormData) => Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Remove ${name} from the queue`}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        Remove from queue
      </Button>
      {isOpen && (
        <form action={press}>
          <input type="hidden" name="project" value={id} />
          <Over
            title={`Remove ${name} from the queue?`}
            description="Your yes to its tasks is taken back. If you add it again, each task needs a new yes. A worker that's on a task goes on, and tasks that wait for a merge stop."
            onClose={close}
            buttons={
              <>
                <Button size="lg" onClick={close}>
                  Keep it
                </Button>
                <SubmitButton
                  size="lg"
                  variant="danger-solid"
                  working="Removing…"
                >
                  Remove project
                </SubmitButton>
              </>
            }
          />
        </form>
      )}
    </>
  );
}
