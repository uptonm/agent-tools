"use client";

import { type ClipboardEvent, type MouseEvent, useRef, useState } from "react";
import { PasswordField } from "../../../../design/field";
import { SubmitButton } from "../../../../design/submit-button";
import styles from "./guide.module.css";

/** A key is one long word. Anything else on the clipboard is nobody's business, so it isn't sent. */
const isKeyLike = (text: string) => /^[^\s/]{16,}$/.test(text);

/** Brings a key back from another tab with one press, and connects with it. */
export function PasteKey({
  name,
  label,
  service,
}: {
  name: string;
  label: string;
  /** What the key is from: "UniFi". */
  service: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();
  const [isFilled, setIsFilled] = useState(false);

  function bring(text: string) {
    const field = input.current;
    if (!field) return;
    field.value = text;
    setIsFilled(true);
    setProblem(undefined);
    field.form?.requestSubmit();
  }

  async function press(event: MouseEvent) {
    // A key in the field goes as it is.
    if (input.current?.value) return;
    event.preventDefault();
    // Only ever read here, after this press.
    const text = await navigator.clipboard?.readText().catch(() => undefined);
    if (text === undefined) {
      setProblem(
        "Your browser doesn’t let this page read the clipboard. Paste the key into this field instead.",
      );
      input.current?.focus();
    } else if (isKeyLike(text.trim())) {
      bring(text.trim());
    } else {
      setProblem(
        text.trim()
          ? `What you copied last doesn’t look like a key, so it wasn’t used. Copy the key in ${service}, then press again.`
          : `Nothing is copied yet. Copy the key in ${service}, then press again.`,
      );
    }
  }

  function paste(event: ClipboardEvent) {
    const text = event.clipboardData.getData("text").trim();
    if (!isKeyLike(text)) return;
    event.preventDefault();
    bring(text);
  }

  return (
    <>
      <PasswordField
        ref={input}
        name={name}
        label={label}
        help="Saved encrypted, and never shown again."
        error={problem}
        required
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onPaste={paste}
        onInput={({ currentTarget }) => setIsFilled(currentTarget.value !== "")}
      />
      <SubmitButton
        size="lg"
        variant="primary"
        className="main-action"
        working={`Asking ${service}…`}
        onClick={press}
      >
        {isFilled ? (
          "Connect"
        ) : (
          <>
            <span className={styles.scripted}>Paste and connect</span>
            <span className={styles.unscripted}>Connect</span>
          </>
        )}
      </SubmitButton>
    </>
  );
}
