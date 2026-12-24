"use client";

import { Button, type ButtonProps } from "@agent-tools/design-kit";
import { useLayoutEffect, useState } from "react";
import { useFormStatus } from "react-dom";

type Props = Omit<ButtonProps, "type" | "size" | "loading"> & {
  name: string;
  value: string;
};

/** One of the answers in a form. Once one is pressed, none can be. */
export function AnswerButton({ name, value, disabled, ...button }: Props) {
  const { pending, data } = useFormStatus();
  return (
    <Button
      {...button}
      type="submit"
      name={name}
      value={value}
      size="touch"
      block
      disabled={disabled || pending}
      loading={pending && data.get(name) === value}
    />
  );
}

/** Longer than a double tap. */
const PAUSE_MS = 600;

/**
 * Can't be pressed at once. The button before it, "It matches", is in nearly
 * the same place, and a double tap there would connect a machine unread.
 */
export function ConnectButton() {
  // As the server sends it, so that it also works without a script.
  const [isReady, setIsReady] = useState(true);
  useLayoutEffect(() => {
    setIsReady(false);
    const timer = setTimeout(() => setIsReady(true), PAUSE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <AnswerButton
      name="answer"
      value="connected"
      variant="primary"
      disabled={!isReady}
    >
      Connect
    </AnswerButton>
  );
}
