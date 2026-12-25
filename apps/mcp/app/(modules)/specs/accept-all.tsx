"use client";

import { InlineAlert } from "@agent-tools/design-kit";
import { useActionState } from "react";
import { SubmitButton } from "../../../design/submit-button";
import type { Seen } from "../../../repo-texts/waiting";
import { count } from "../../../texts/hidden";
import { acceptAll } from "./actions";
import styles from "./page.module.css";
import { useIsSettled } from "./settled";

/**
 * On top of the list, for all that waits in a repo. When some of it wasn't
 * accepted, this stays to say so.
 */
export function AcceptAll({
  repo,
  seen,
  others,
}: {
  repo: string;
  seen: readonly Seen[];
  /** How many more wait, and have to be opened. */
  others: number;
}) {
  const all = seen.map(({ blob, place }) => `${blob ?? ""} ${place}`);
  const isSettled = useIsSettled(all.join("\n"));
  const [{ problem }, accept] = useActionState(acceptAll, {});
  const many = all.length;
  if (many === 0) {
    return problem && <InlineAlert tone="warning">{problem}</InlineAlert>;
  }
  const [wait, one] = many === 1 ? ["waits", "it"] : ["wait", "one"];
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
        Open {one} in the list below to see what's different. Agents go by what
        you accept.
        {others > 0 &&
          ` ${others} more ${others === 1 ? "isn't" : "aren't"} in this press, and the list says why.`}
      </p>
      {problem && <p className={styles.one}>{problem}</p>}
    </InlineAlert>
  );
}
