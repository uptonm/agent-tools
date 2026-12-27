"use client";

import { Button, InlineAlert, TextLink } from "@agent-tools/design-kit";
import { useActionState } from "react";
import { OneOf } from "../../../../design/one-of";
import { SubmitButton } from "../../../../design/submit-button";
import { ReadDiff } from "../read-diff";
import { acceptIt, putItBack } from "./actions";
import styles from "./review.module.css";

export function Decide({
  place,
  blob,
  version,
  canPutBack,
  canAccept,
  next,
}: {
  place: string;
  blob: string;
  version: string;
  canPutBack: boolean;
  canAccept: boolean;
  next: string;
}) {
  const [back, putBack] = useActionState(putItBack, {});
  const [accepted, accept] = useActionState(acceptIt, {});
  const subject = (
    <>
      <input type="hidden" name="place" value={place} />
      <input type="hidden" name="blob" value={blob} />
    </>
  );
  const problem = accepted.problem ?? back.problem;
  return (
    <OneOf>
      {problem && <InlineAlert tone="warning">{problem}</InlineAlert>}
      {back.needless && <InlineAlert tone="info">{back.needless}</InlineAlert>}
      {back.ending && (
        <InlineAlert tone="info">
          {back.ending.line}.{" "}
          {back.ending.link && (
            <TextLink href={back.ending.link} external>
              Open on GitHub
            </TextLink>
          )}
        </InlineAlert>
      )}
      {canAccept ? (
        <form action={accept}>
          {subject}
          <input type="hidden" name="version" value={version} />
          <ReadDiff />
        </form>
      ) : (
        <InlineAlert tone="warning">
          The full diff is unavailable. This change can’t be accepted here.
        </InlineAlert>
      )}
      <div className={styles.secondary}>
        <Button href={next} size="md" variant="ghost">
          Leave pending
        </Button>
        {canPutBack && (
          <form action={putBack}>
            {subject}
            <SubmitButton
              size="md"
              icon="arrow-left"
              working="Putting it back…"
            >
              Put it back
            </SubmitButton>
          </form>
        )}
      </div>
    </OneOf>
  );
}
