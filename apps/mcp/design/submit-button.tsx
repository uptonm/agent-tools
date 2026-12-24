"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "./button";

/** For a form that can take a while. Says so, and can't be pressed again meanwhile. */
export function SubmitButton({
  children,
  working,
  isDisabled = false,
  ...look
}: Omit<ComponentProps<typeof Button>, "type" | "disabled"> & {
  working: string;
  isDisabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button {...look} disabled={pending || isDisabled}>
      {pending ? working : children}
    </Button>
  );
}
