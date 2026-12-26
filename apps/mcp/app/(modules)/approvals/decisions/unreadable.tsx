import { InlineAlert } from "@agent-tools/design-kit";
import { useId } from "react";
import { UNREADABLE, type Unreadable } from "../../../../decisions/look";
import { Stack } from "../../../../design/page";
import { SubmitButton } from "../../../../design/submit-button";
import { ago } from "../../../../server/time";
import { Decision as Deciding } from "../decision";
import request from "../request.module.css";
import { dropUnread } from "./actions";
import styles from "./one.module.css";
import { KindTile } from "./rows";
import { viewOf } from "./views";

/** One that can't be read any more. All that's left is to drop it. */
export function OneUnreadable({
  decision: { id, kind, status, createdAt },
  isAlone,
}: {
  decision: Unreadable;
  /** Whether the page is about nothing else. */
  isAlone: boolean;
}) {
  const titleId = useId();
  const Title = isAlone ? "h1" : "h2";
  const isOpen = ["waiting", "answered", "stuck"].includes(status);
  return (
    <article aria-labelledby={titleId} className={request.request}>
      <div className={request.by}>
        <KindTile kind={kind} size={24} />
        <div className={`${styles.who} ${styles.line}`}>
          <span>{viewOf(kind).name}</span>
          <span className="ls-time">{ago(createdAt)}</span>
        </div>
      </div>
      <Title id={titleId} className="ls-h1">
        {UNREADABLE}
      </Title>
      <div className={request.body}>
        <Stack>
          {isOpen ? (
            <InlineAlert tone="danger">
              Agent Tools can't read this any more, so you can only drop it.
              That takes it off your list, and what was already done stays. You
              can be asked the same again.
            </InlineAlert>
          ) : (
            <InlineAlert tone="neutral">
              {status === "dropped" ? "You dropped this." : "This is over."} You
              can be asked the same again.
            </InlineAlert>
          )}
        </Stack>
        {isOpen && (
          <Deciding key={id}>
            <div className={request.buttons}>
              <form action={dropUnread}>
                <input type="hidden" name="id" value={id} />
                <SubmitButton size="lg" working="Dropping…">
                  Drop it
                </SubmitButton>
              </form>
            </div>
          </Deciding>
        )}
      </div>
    </article>
  );
}
