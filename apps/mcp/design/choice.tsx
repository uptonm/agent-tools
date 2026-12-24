"use client";

import { BottomSheet, Button } from "@agent-tools/design-kit";
import { type ReactNode, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import styles from "./choice.module.css";

export interface Option {
  value: string;
  /** One or two words. */
  label: string;
  about: string;
}

interface Props {
  /** What it's called in the form. */
  name: string;
  /** The ID of what says what the choice is for. */
  labelledBy?: string;
  /** The same in words, where nothing on the page says it. */
  label?: string;
  options: readonly Option[];
  chosen: string;
  /** For a phone without room for all options: what the sheet says above them. */
  sheet?: { title: string; description: ReactNode; lead?: ReactNode };
}

/**
 * One of a few, and a press on one sends the form it's in. Looks like the kit's
 * SegmentedControl, which can't send a form. With a `sheet`, a phone opens that.
 * Nothing is disabled while it's sent, because that would lose the focus.
 */
export function Choice({
  name,
  labelledBy,
  label,
  options,
  chosen,
  sheet,
}: Props) {
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const { pending, data } = useFormStatus();
  const now = pending ? data.get(name) : chosen;
  const press = (value: string) =>
    row.current?.querySelector<HTMLElement>(`[value="${value}"]`)?.click();
  return (
    <>
      <div
        ref={row}
        role="radiogroup"
        aria-labelledby={labelledBy}
        aria-label={label}
        aria-busy={pending}
        className={`ls-segment ${sheet ? styles.row : ""} ${pending ? styles.busy : ""}`}
      >
        {options.map(({ value, label }) => (
          // biome-ignore lint/a11y/useSemanticElements: a radio button doesn't send a form.
          <button
            key={value}
            type="submit"
            name={name}
            value={value}
            role="radio"
            aria-checked={value === now}
            className="ls-reset"
          >
            {label}
          </button>
        ))}
      </div>
      {sheet && (
        <>
          <Button
            id={id}
            iconEnd="chevron-down"
            className={`${styles.opener} ${pending ? styles.busy : ""}`}
            aria-haspopup="dialog"
            aria-labelledby={`${labelledBy} ${id}`}
            onClick={() => setIsOpen(true)}
          >
            {options.find(({ value }) => value === now)?.label}
          </Button>
          <BottomSheet
            {...sheet}
            open={isOpen}
            onClose={() => setIsOpen(false)}
            items={options.map(({ value, label, about }) => ({
              label,
              description: about,
              checked: value === now,
              onSelect: () => press(value),
            }))}
          />
        </>
      )}
    </>
  );
}
