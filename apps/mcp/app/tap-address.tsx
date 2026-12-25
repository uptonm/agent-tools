"use client";

import { Button, ExternalLinkButton, TextLink } from "@agent-tools/design-kit";
import { useState } from "react";
import { Over } from "../design/over";
import styles from "./tap-address.module.css";

/**
 * An address in an agent's message. A tap shows all of it, and only Open goes
 * there. It's a button until then, so that nothing looks at the address before:
 * a phone loads a preview of a link when somebody holds it.
 */
export function TapAddress({
  address,
  children,
}: {
  /** As a browser reads it, which can be different from how it's written. */
  address: string;
  /** As the agent wrote it. */
  children: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <bdi dir="ltr" className={styles.written}>
        <TextLink inline aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
          {children}
        </TextLink>
      </bdi>
      {isOpen && (
        <Over
          title="Open this address?"
          description="An agent wrote it. Opening it doesn't answer the agent."
          onClose={close}
          buttons={
            <>
              <Button size="lg" onClick={close}>
                Cancel
              </Button>
              <ExternalLinkButton size="lg" href={address} onClick={close}>
                Open
              </ExternalLinkButton>
            </>
          }
        >
          <div className={styles.place}>
            <p className={styles.host}>{new URL(address).host}</p>
            <p>{address}</p>
          </div>
        </Over>
      )}
    </>
  );
}
