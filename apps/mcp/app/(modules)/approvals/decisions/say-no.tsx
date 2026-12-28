"use client";

import { Button, type ButtonProps } from "@agent-tools/design-kit";
import { useState } from "react";
import { TextAreaField } from "../../../../design/field";
import { Over } from "../../../../design/over";
import { SubmitButton } from "../../../../design/submit-button";
import { sayNo, takeBack } from "./actions";

/** A no, with room for a sentence. Without scripts, one press says no without one. */
export function SayNo({
  id,
  seen,
  label,
  why,
  longest,
  withdraw = false,
  main,
}: {
  id: string;
  seen: string;
  label: string;
  why: { title: string; about: string };
  /** How many characters there's room for. */
  longest: number;
  withdraw?: boolean;
  /** What its last button looks like. */
  main: Pick<ButtonProps, "variant">;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <form action={withdraw ? takeBack : sayNo}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="seen" value={seen} />
      <SubmitButton
        size={withdraw ? "md" : "lg"}
        aria-haspopup="dialog"
        onClick={(event) => {
          event.preventDefault();
          setIsOpen(true);
        }}
      >
        {label}
      </SubmitButton>
      {isOpen && (
        <Over
          title={why.title}
          description={why.about}
          onClose={close}
          buttons={
            <>
              <Button size="lg" onClick={close}>
                Cancel
              </Button>
              <SubmitButton size="lg" {...main} working="Saving…">
                {label}
              </SubmitButton>
            </>
          }
        >
          <TextAreaField
            label="In your words"
            optional={!withdraw}
            required={withdraw}
            name="why"
            rows={3}
            maxLength={longest}
          />
        </Over>
      )}
    </form>
  );
}
