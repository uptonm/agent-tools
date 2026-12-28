import { asLines } from "../../../approvals/as-lines";
import type { DelegatedAnswer } from "../../../db/approval-answers";
import { Stack } from "../../../design/page";
import { TitledCard } from "../../../design/titled-card";
import { ago } from "../../../server/time";
import { AgentPlace, AgentPortrait } from "../../agent-place";
import { Name, Untrusted, UntrustedLine } from "../../untrusted";
import styles from "./inbox.module.css";

export function DelegatedBy({ answer }: { answer: DelegatedAnswer }) {
  return (
    <>
      Answered by{" "}
      {answer.agentPicture && (
        <AgentPortrait name={answer.agentName} picture={answer.agentPicture} />
      )}{" "}
      <Name text={answer.agentName} /> for you
    </>
  );
}

export function DelegatedSummary({ answer }: { answer: DelegatedAnswer }) {
  const { answeredAt, agentPlace } = answer;
  return (
    <span className={styles.delegated}>
      <span className={styles.delegateLine}>
        <DelegatedBy answer={answer} />
      </span>
      <span className={styles.delegateLine}>
        <AgentPlace text={agentPlace} />
        <time
          className="ls-time"
          dateTime={answeredAt.toISOString()}
          title={answeredAt.toUTCString()}
        >
          {ago(answeredAt)}
        </time>
      </span>
      <UntrustedLine text={answer.answer} />
    </span>
  );
}

export function Delegation({ answer }: { answer: DelegatedAnswer }) {
  const { answeredAt, agentPlace, context } = answer;
  return (
    <TitledCard title="Answer">
      <Stack>
        <div>
          <p>
            <DelegatedBy answer={answer} /> <AgentPlace text={agentPlace} />
          </p>
          <time className="ls-time" dateTime={answeredAt.toISOString()}>
            {answeredAt.toLocaleString("en-US", {
              dateStyle: "medium",
              timeStyle: "long",
              timeZone: "UTC",
            })}
          </time>
        </div>
        <Untrusted text={answer.answer} whole />
        <details>
          <summary>What they answered</summary>
          <Untrusted text={asLines(JSON.parse(context))} />
        </details>
      </Stack>
    </TitledCard>
  );
}
