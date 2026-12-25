"use client";

import { InlineAlert } from "@agent-tools/design-kit";
import { useActionState } from "react";
import { SubmitButton } from "../../../design/submit-button";
import type { FirstOnes } from "../../../repo-texts/read";
import { count } from "../../../texts/hidden";
import { acceptAll } from "./actions";
import styles from "./page.module.css";
import { useIsSettled } from "./settled";

/**
 * On top of the list, for what a repo had when it was read for the first time.
 * When some of it wasn't accepted, this stays to say so.
 */
export function AcceptAll({
  repo,
  seen,
  unreadable,
}: FirstOnes & { repo: string }) {
  const all = seen.map(({ blob, place }) => `${blob} ${place}`);
  const isSettled = useIsSettled(all.join("\n"));
  const [{ problem }, accept] = useActionState(acceptAll, {});
  const many = all.length;
  if (many === 0) {
    return problem && <InlineAlert tone="warning">{problem}</InlineAlert>;
  }
  const [wait, them] = many === 1 ? ["waits", "it"] : ["wait", "them"];
  return (
    <InlineAlert
      tone="info"
      title={`${count(many, "spec")} in ${repo} ${wait} for you`}
      actions={
        <form action={accept}>
          {all.map((one) => (
            <input key={one} type="hidden" name="seen" value={one} />
          ))}
          <SubmitButton
            size="sm"
            variant="primary"
            disabled={!isSettled}
            working="Accepting…"
          >
            {many === 1 ? "Accept it" : `Accept all ${many}`}
          </SubmitButton>
        </form>
      }
    >
      <p className={styles.one}>
        Agents get {them} once you accept {them}.
        {unreadable > 0 &&
          ` ${unreadable} more can't be shown here, so ${unreadable === 1 ? "it" : "they"} can't be accepted.`}
      </p>
      {problem && <p className={styles.one}>{problem}</p>}
    </InlineAlert>
  );
}
