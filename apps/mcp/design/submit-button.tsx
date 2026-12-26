"use client";

import { Button, type ButtonProps } from "@agent-tools/design-kit";
import { useFormStatus } from "react-dom";
import { useOneOf } from "./one-of";

/** The kit's button, for a form that can take a while. It can't be pressed again meanwhile. */
export function SubmitButton({
  working,
  keepSize,
  disabled,
  children,
  ...button
}: Omit<ButtonProps, "type" | "loading"> & {
  /** What it says meanwhile. */
  working?: string;
  /** Keep the label and width while submitting. */
  keepSize?: boolean;
}) {
  const { pending } = useFormStatus();
  const isOtherSent = useOneOf(pending);
  return (
    <Button
      {...button}
      type="submit"
      loading={pending && !keepSize}
      disabled={disabled || isOtherSent || (keepSize && pending)}
    >
      {pending && working && !keepSize ? working : children}
    </Button>
  );
}
