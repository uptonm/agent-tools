"use client";

// Adapted from Pierre DiffsHub's DraftAnnotation and ExampleAnnotation.
// Copyright 2025 Pierre Computer Company, Apache-2.0 (public/licenses/diffshub.md).
// Uses the app's controls and local draft state, with no posting or demo personas.
// Source: pierrecomputer/pierre@98c084c, apps/diffshub/components/DraftAnnotation.tsx.
// Direct port with local callbacks, CSS Modules for Tailwind and kit buttons.
import { Button, Icon } from "@agent-tools/design-kit";
import { useUser } from "@clerk/nextjs";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import styles from "./line-viewer.module.css";

function CommentAuthorAvatar() {
  const { user } = useUser();
  const [failed, setFailed] = useState<string>();
  const src = user?.hasImage && user.imageUrl;
  return (
    <span aria-hidden="true" className={styles.reviewer}>
      {src && src !== failed ? (
        <Image
          unoptimized
          alt=""
          width={32}
          height={32}
          src={src}
          referrerPolicy="no-referrer"
          onError={() => setFailed(src)}
        />
      ) : (
        <Icon name="user" size={18} />
      )}
    </span>
  );
}

interface ComposerProps {
  label: string;
  initial: string;
  onInput: (message: string) => void;
  onSave: (message: string) => void;
  onCancel: () => void;
}

export function DraftAnnotation({
  label,
  initial,
  onInput,
  onSave,
  onCancel,
}: ComposerProps) {
  const [message, setMessage] = useState(initial);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const trimmedMessage = message.trim();

  function handleSave() {
    if (trimmedMessage.length === 0) {
      return;
    }
    onSave(trimmedMessage);
  }

  function tryCancel() {
    if (trimmedMessage.length > 0 && !window.confirm("Discard this comment?")) {
      return;
    }
    onCancel();
  }

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea == null) {
      return;
    }

    textarea.focus({ preventScroll: true });
    const cursorIndex = textarea.value.length;
    textarea.setSelectionRange(cursorIndex, cursorIndex);
    const frame = requestAnimationFrame(() => {
      textarea.form?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <form
      className={`${styles.comment} ${styles.composer}`}
      aria-label={`Comment on ${label}`}
      onSubmit={(event) => {
        event.preventDefault();
        handleSave();
      }}
    >
      <div className={styles.message}>
        <CommentAuthorAvatar />
        <textarea
          ref={textareaRef}
          value={message}
          onChange={({ currentTarget }) => {
            setMessage(currentTarget.value);
            onInput(currentTarget.value);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") {
              event.preventDefault();
              tryCancel();
              return;
            }

            if ((!event.shiftKey && !event.metaKey) || event.key !== "Enter") {
              return;
            }

            event.preventDefault();
            handleSave();
          }}
          aria-label={`Add a comment on ${label}`}
          placeholder="Add a comment…"
          rows={2}
        />
      </div>
      <div className={styles.actions}>
        <Button
          type="button"
          className={styles.cancel}
          variant="ghost"
          onClick={tryCancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          className={styles.send}
          aria-label="Save local comment"
          disabled={!trimmedMessage}
          icon="arrow-up"
        />
        <Button
          type="submit"
          variant="primary"
          className={styles.submit}
          aria-label="Submit local comment"
          disabled={!trimmedMessage}
          iconEnd="arrow-right"
        >
          Submit
        </Button>
      </div>
    </form>
  );
}

export function SavedAnnotation({
  label,
  message,
  selected,
  editing,
  onToggle,
  onEdit,
  onDelete,
}: {
  label: string;
  message: string;
  selected: boolean;
  editing: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className={`${styles.comment} ${styles.saved}`}>
      <CommentAuthorAvatar />
      <div className={styles.words}>
        <strong>You</strong> <span>{label}</span>
        <p>{message}</p>
      </div>
      <Button
        variant="ghost"
        className={styles.highlight}
        aria-label={`Highlight ${label}`}
        aria-pressed={selected}
        onClick={onToggle}
      />
      <div className={styles.manage}>
        <Button
          size="sm"
          icon="edit"
          disabled={editing}
          aria-label={`Edit comment on ${label}`}
          onClick={onEdit}
        />
        <Button
          size="sm"
          icon="x"
          aria-label={`Delete comment on ${label}`}
          onClick={onDelete}
        />
      </div>
    </div>
  );
}
