"use client";

import { Button, type ButtonProps } from "@agent-tools/design-kit";
import { useFormStatus } from "react-dom";

/** The kit's button, for a form that can take a while. It can't be pressed again meanwhile. */
export function SubmitButton({
  working,
  children,
  ...button
}: Omit<ButtonProps, "type" | "loading"> & {
  /** What it says meanwhile. */
  working?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button {...button} type="submit" loading={pending}>
      {pending && working ? working : children}
    </Button>
  );
}
