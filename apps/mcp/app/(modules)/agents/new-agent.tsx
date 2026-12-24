import { Avatar, Card, InlineAlert } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { OneOf } from "../../../design/one-of";
import { Stack } from "../../../design/page";
import { SubmitButton } from "../../../design/submit-button";
import { ago } from "../../../time";
import { Untrusted } from "../../untrusted";
import { allow, disconnect } from "./actions";
import type { Agent } from "./levels";
import styles from "./new-agent.module.css";
import { ReturnsTo } from "./returns-to";

/** One that signed in and waits: who it says it is, what it would get, and then the two buttons. */
export function NewAgent({
  agent: { id, name, returnsTo, approvedAt },
  isAlone,
  children,
}: {
  agent: Agent;
  /** Whether the page is about nothing else. */
  isAlone?: boolean;
  /** What it would get. */
  children: ReactNode;
}) {
  const Title = isAlone ? "h1" : "h3";
  return (
    <Card>
      <div className={styles.by}>
        <Avatar name="Agent" bot size={32} />
        <div className={styles.who}>
          <Title className={styles.name}>
            <Untrusted text={name} />
          </Title>
          <ReturnsTo address={returnsTo} />
        </div>
        <span className="ls-time">{ago(approvedAt)}</span>
      </div>
      <Stack>
        <InlineAlert tone="warning">
          It signed in with your account. If you didn't just connect it
          yourself, don't allow it.
        </InlineAlert>
        <p className={styles.gets}>What it gets once you allow it</p>
        {children}
      </Stack>
      <div className={styles.buttons}>
        <OneOf>
          <form action={disconnect}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton size="lg" working="Keeping it out…">
              Don't allow
            </SubmitButton>
          </form>
          <form action={allow}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton size="lg" variant="primary" working="Allowing…">
              Allow
            </SubmitButton>
          </form>
        </OneOf>
      </div>
    </Card>
  );
}
