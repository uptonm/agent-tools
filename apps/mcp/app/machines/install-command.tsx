"use client";

import { useActionState } from "react";
import { CopyButton } from "./copy-button";
import { makeInstallCommand } from "./make-install-command";

/** One command that installs the CLI on a new machine. */
export function InstallCommand({ minutes }: { minutes: number }) {
  const [command, make, isPending] = useActionState(makeInstallCommand, "");
  return (
    <form action={make}>
      <button type="submit" disabled={isPending}>
        Make an install command
      </button>
      {command && (
        <>
          <p>
            Paste this on the new machine within {minutes} minutes. It works
            once.
          </p>
          <p>
            <CopyButton key={command} text={command} />
          </p>
        </>
      )}
    </form>
  );
}
