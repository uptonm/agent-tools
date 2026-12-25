"use client";

import { Button, TextLink } from "@agent-tools/design-kit";
import { type ReactNode, useActionState, useEffect, useState } from "react";
import { ActionBar } from "../../../../design/action-bar";
import { OneOf } from "../../../../design/one-of";
import { SubmitButton } from "../../../../design/submit-button";
import { acceptIt, putItBack } from "./actions";
import type { Pressed } from "./pressed";

/** Long enough for a thumb that was already on its way. */
const SETTLE_MS = 1_000;

/** False for a moment after the page has something else on it, so that nobody accepts what they haven't seen. */
function useIsSettled(blob: string): boolean {
  const [settled, setSettled] = useState(blob);
  useEffect(() => {
    if (settled === blob) return;
    const timer = setTimeout(() => setSettled(blob), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settled, blob]);
  return settled === blob;
}

/**
 * For a spec with a mark: put it back in the repo, or accept what's there. When
 * there was nothing to do, the mark is gone, and this stays to say so.
 */
export function Decide({
  place,
  blob,
  canPutBack,
  canAccept,
  note,
}: {
  place: string;
  /** The ID of what the page shows. Empty when the file was deleted. */
  blob: string;
  canPutBack: boolean;
  canAccept: boolean;
  /** What's to decide, or why one of the buttons isn't there. */
  note: ReactNode;
}) {
  const hasButtons = canPutBack || canAccept;
  const [first, setFirst] = useState(blob);
  if (!hasButtons && first !== blob) setFirst(blob);
  const isSettled = useIsSettled(blob);
  const [back, putBack] = useActionState(putItBack, {});
  const [accepted, accept] = useActionState(acceptIt, {});
  const [read, setRead] = useState<Pressed>();
  if (back.needless && back !== read) {
    return (
      <ActionBar note={<span role="status">{back.needless}</span>}>
        <Button size="lg" onClick={() => setRead(back)}>
          Close
        </Button>
      </ActionBar>
    );
  }
  if (!hasButtons) return null;
  const about = (
    <>
      <input type="hidden" name="place" value={place} />
      <input type="hidden" name="blob" value={blob} />
    </>
  );
  return (
    <ActionBar
      note={
        <span role="status">
          <Said
            pressed={accepted.problem ? accepted : back}
            hasChanged={blob !== first}
          >
            {note}
          </Said>
        </span>
      }
    >
      <OneOf>
        {canPutBack && (
          <form action={putBack}>
            {about}
            <SubmitButton
              size="lg"
              disabled={!isSettled}
              working="Putting it back…"
            >
              Put it back
            </SubmitButton>
          </form>
        )}
        {canAccept && (
          <form action={accept}>
            {about}
            <SubmitButton
              size="lg"
              variant="primary"
              disabled={!isSettled}
              working="Accepting…"
            >
              Accept it
            </SubmitButton>
          </form>
        )}
      </OneOf>
    </ActionBar>
  );
}

function Said({
  pressed: { problem, ending },
  hasChanged,
  children,
}: {
  pressed: Pressed;
  /** Whether the page has something else on it than when it was opened. */
  hasChanged: boolean;
  children: ReactNode;
}) {
  if (hasChanged) {
    return "It has changed since you opened this page. Look at it again.";
  }
  if (problem) return problem;
  if (!ending) return children;
  return (
    <>
      {ending.line}.{" "}
      {ending.link && (
        <TextLink href={ending.link} external>
          Open on GitHub
        </TextLink>
      )}
    </>
  );
}
