"use client";

import {
  AppIconTile,
  Button,
  ListRow,
  StatusIndicator,
} from "@agent-tools/design-kit";
import { useState } from "react";
import { SubmitButton } from "../../../design/submit-button";
import { systemName } from "../../../server/system-name";
import type { MachineChoice } from "./machine-field";
import { useRepeatedCheck } from "./repeated-check";
import styles from "./setup.module.css";

/** Waits for a machine that wasn't connected yet when the page was opened, and shows the way on. */
export function AwaitMachine({
  machines,
  check,
}: {
  machines: MachineChoice[];
  check(): Promise<void>;
}) {
  const [known] = useState(() => new Set(machines.map(({ id }) => id)));
  const added = machines.find(({ id }) => !known.has(id));
  const isOver = useRepeatedCheck(check, !added);
  if (added) {
    return (
      <div className={styles.found}>
        <ListRow
          lead={<AppIconTile name="Machine" icon="server" size={32} />}
          title={added.name}
          subtitle={`${systemName(added.system)}, signed in`}
          actions={
            <Button
              href={`/home-connection?machine=${added.id}`}
              variant="primary"
            >
              Go on
            </Button>
          }
        />
      </div>
    );
  }
  return (
    <form action={check} className={styles.waiting}>
      {isOver ? (
        <p>
          Nothing yet. If the command is still running, finish it first. If it
          stopped, run it again: it goes on from there, or says what's wrong.
        </p>
      ) : (
        <StatusIndicator busy>Waiting for your machine…</StatusIndicator>
      )}
      <SubmitButton icon="refresh" working="Checking…">
        Check now
      </SubmitButton>
    </form>
  );
}
