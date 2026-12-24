"use client";

import { Button, type ButtonProps } from "@agent-tools/design-kit";
import { useFormStatus } from "react-dom";
import { useOneOf } from "./one-of";

/** The kit's button, for a form that can take a while. It can't be pressed again meanwhile. */
export function SubmitButton({
  working,
  disabled,
  children,
  ...button
}: Omit<ButtonProps, "type" | "loading"> & {
  /** What it says meanwhile. */
  working?: string;
}) {
  const { pending } = useFormStatus();
  const isOtherSent = useOneOf(pending);
  return (
    <Button
      {...button}
      type="submit"
      loading={pending}
      disabled={disabled || isOtherSent}
    >
      {pending && working ? working : children}
    </Button>
  );
}
