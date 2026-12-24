"use client";

import { SubmitButton } from "../../../design/submit-button";
import { useRepeatedCheck } from "./repeated-check";

/** Looks again. While something is about to happen, it also presses itself every few seconds. */
export function CheckButton({
  check,
  isWaiting,
}: {
  check(): Promise<void>;
  isWaiting: boolean;
}) {
  useRepeatedCheck(check, isWaiting);
  return (
    <form action={check}>
      <SubmitButton icon="refresh" working="Checking…">
        Check now
      </SubmitButton>
    </form>
  );
}
