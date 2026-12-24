"use client";

import { CopyField } from "@agent-tools/design-kit";
import { useActionState } from "react";
import { SubmitButton } from "../../../design/submit-button";
import { makeInstallCommand } from "./make-install-command";
import styles from "./page.module.css";

/** One command that installs the CLI on a new machine. */
export function InstallCommand({ minutes }: { minutes: number }) {
  const [command, make] = useActionState(makeInstallCommand, "");
  return (
    <>
      <form action={make}>
        <SubmitButton
          size="lg"
          variant="primary"
          className="main-action"
          working="Making it…"
        >
          Make an install command
        </SubmitButton>
      </form>
      {command && (
        <div role="status" className={styles.made}>
          <p className="ls-help">
            Paste this on the new machine within {minutes} minutes. It works
            once.
          </p>
          <CopyField key={command} label="Install command" value={command} />
        </div>
      )}
    </>
  );
}
