"use client";

import { Button, ExternalLinkButton, TextLink } from "@agent-tools/design-kit";
import { type MouseEvent, useState } from "react";
import { Over } from "../design/over";
import styles from "./tap-address.module.css";

/** Where an address goes, all of it, before anything does. */
export function AskToOpen({
  address,
  onClose,
}: {
  address: string;
  onClose: () => void;
}) {
  return (
    <Over
      title="Open this address?"
      description="An agent wrote it. Opening it doesn't answer the agent."
      onClose={onClose}
      buttons={
        <>
          <Button size="lg" onClick={onClose}>
            Cancel
          </Button>
          <ExternalLinkButton size="lg" href={address} onClick={onClose}>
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
  );
}

/**
 * An address in an agent's message. A tap shows all of it, and only Open goes
 * there. Until then, the link itself leads nowhere, because a phone loads a
 * preview of one when somebody holds it. It's no button: that would be a box in
 * the middle of the text, and not break like the words around it.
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
  return (
    <>
      <bdi dir="ltr">
        <TextLink
          inline
          href="#"
          aria-haspopup="dialog"
          onClick={(event: MouseEvent) => {
            event.preventDefault();
            setIsOpen(true);
          }}
        >
          {children}
        </TextLink>
      </bdi>
      {isOpen && (
        <AskToOpen address={address} onClose={() => setIsOpen(false)} />
      )}
    </>
  );
}
