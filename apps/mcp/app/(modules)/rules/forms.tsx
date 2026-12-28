"use client";

import { InlineAlert, ListRow, TextLink } from "@agent-tools/design-kit";
import { useActionState } from "react";
import { OneOf } from "../../../design/one-of";
import { SubmitButton } from "../../../design/submit-button";
import { ReadDiff } from "../specs/read-diff";
import { acceptIt, putBackIt, takeRepo } from "./actions";

/** The repos that can hold the rules, with a button for each. */
export function PickRepo({
  repos,
}: {
  repos: readonly { id: number; name: string }[];
}) {
  const [picked, pick] = useActionState(takeRepo, {});
  return (
    <OneOf>
      {picked.problem && (
        <InlineAlert tone="warning">{picked.problem}</InlineAlert>
      )}
      <div>
        {repos.map((repo) => (
          <ListRow
            key={repo.id}
            title={repo.name}
            actions={
              <form action={pick}>
                <input type="hidden" name="repo" value={repo.id} />
                <SubmitButton size="md" working="Reading it…">
                  Use this repo
                </SubmitButton>
              </form>
            }
          />
        ))}
      </div>
    </OneOf>
  );
}

export function Decide({
  path,
  blob,
  version,
  canPutBack,
  whyNot,
}: {
  path: string;
  blob: string;
  version: string;
  canPutBack: boolean;
  /** Why it can't be accepted as it is. */
  whyNot: string | undefined;
}) {
  const [back, putBack] = useActionState(putBackIt, {});
  const [accepted, accept] = useActionState(acceptIt, {});
  const subject = (
    <>
      <input type="hidden" name="path" value={path} />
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
      {whyNot ? (
        <InlineAlert tone="warning">{whyNot}</InlineAlert>
      ) : (
        <form action={accept}>
          {subject}
          <input type="hidden" name="version" value={version} />
          <ReadDiff label="Accept it" />
        </form>
      )}
      {canPutBack && (
        <form action={putBack}>
          {subject}
          <SubmitButton size="md" icon="arrow-left" working="Putting it back…">
            Put it back
          </SubmitButton>
        </form>
      )}
    </OneOf>
  );
}
