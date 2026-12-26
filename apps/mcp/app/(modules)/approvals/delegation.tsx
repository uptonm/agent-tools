import { asLines } from "../../../approvals/as-lines";
import type { DelegatedAnswer } from "../../../db/approval-answers";
import { Stack } from "../../../design/page";
import { TitledCard } from "../../../design/titled-card";
import { AgentPlace } from "../../agent-place";
import { Name, Untrusted } from "../../untrusted";

export function DelegatedBy({ answer }: { answer: DelegatedAnswer }) {
  return (
    <>
      Answered by <Name text={answer.agentName} /> for you
    </>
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
