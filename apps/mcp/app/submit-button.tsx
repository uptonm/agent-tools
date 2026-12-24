"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** For a form that can take a while. Says so, and can't be pressed again meanwhile. */
export function SubmitButton({
  children,
  working,
}: {
  children: ReactNode;
  working: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}>
      {pending ? working : children}
    </button>
  );
}
