"use client";

import { Button, ExternalLinkButton } from "@agent-tools/design-kit";
import { useNextStep } from "../../../../design/steps";
import styles from "./guide.module.css";

/** Opens the service in a new tab, which gets no hold of this one. Here it goes on meanwhile. */
export function OpenPage({
  href,
  children,
}: {
  href: string;
  children: string;
}) {
  return (
    <ExternalLinkButton
      href={href}
      size="lg"
      variant="primary"
      className="main-action"
      onClick={useNextStep()}
    >
      {children}
    </ExternalLinkButton>
  );
}

/** For who made a key before, or whose phone loaded this page again meanwhile. */
export function HaveIt() {
  return (
    <span className={styles.scripted}>
      <Button size="lg" variant="ghost" onClick={useNextStep()}>
        I have the key
      </Button>
    </span>
  );
}
