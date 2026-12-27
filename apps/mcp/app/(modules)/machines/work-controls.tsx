"use client";

import { Button } from "@agent-tools/design-kit";
import { useState } from "react";
import { Over } from "../../../design/over";
import { SubmitButton } from "../../../design/submit-button";
import { Name } from "../../untrusted";
import { drainWorkerMachine, setCordon } from "./actions";
import styles from "./fleet.module.css";

const choices = {
  Cordon:
    "New work waits or goes to another machine. Work already running can finish.",
  Drain:
    "New work stops here. Running workers are asked to save their work and stop. The machine stays cordoned even if a worker gets stuck.",
  Undrain: "This machine can start new work again when it is available.",
};
export type WorkAction = keyof typeof choices;

export function WorkControls({
  environment,
  name,
  actions,
}: {
  environment: string;
  name: string;
  actions: readonly WorkAction[];
}) {
  const [open, setOpen] = useState<WorkAction>();
  const close = () => setOpen(undefined);
  if (actions.length === 0) return null;
  return (
    <div className={styles.actions}>
      {actions.map((action) => (
        <Button
          key={action}
          size="sm"
          aria-haspopup="dialog"
          aria-label={`${action} ${name}`}
          onClick={() => setOpen(action)}
        >
          {action}
        </Button>
      ))}
      {open && (
        <form
          action={async (form) => {
            await (open === "Drain" ? drainWorkerMachine : setCordon)(form);
            close();
          }}
        >
          <input type="hidden" name="name" value={name} />
          <input type="hidden" name="environment" value={environment} />
          <input
            type="hidden"
            name="cordoned"
            value={open === "Undrain" ? "no" : "yes"}
          />
          <Over
            title={`${open} machine?`}
            description={choices[open]}
            onClose={close}
            buttons={
              <>
                <Button size="lg" onClick={close}>
                  Cancel
                </Button>
                <SubmitButton
                  size="lg"
                  variant={open === "Drain" ? "danger-solid" : "primary"}
                  working="Saving…"
                >
                  {open}
                </SubmitButton>
              </>
            }
          >
            <Name text={name} isWhole />
          </Over>
        </form>
      )}
    </div>
  );
}
