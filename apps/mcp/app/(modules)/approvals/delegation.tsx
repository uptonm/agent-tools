import { asLines } from "../../../approvals/as-lines";
import type { DelegatedAnswer } from "../../../db/approval-answers";
import { TitledCard } from "../../../design/titled-card";
import { Name, Untrusted } from "../../untrusted";

export function DelegatedBy({ answer }: { answer: DelegatedAnswer }) {
  return (
    <>
      Answered by <Name text={answer.agentName} /> for you
    </>
  );
}

export function Delegation({ answer }: { answer: DelegatedAnswer }) {
  return (
    <TitledCard title="Answer">
      <p>
        <DelegatedBy answer={answer} />
      </p>
      <time className="ls-time" dateTime={answer.answeredAt.toISOString()}>
        {answer.answeredAt
          .toISOString()
          .replace("T", " ")
          .replace(/\.\d+Z$/, " UTC")}
      </time>
      <Untrusted text={answer.answer} />
      <Untrusted text={asLines(JSON.parse(answer.context))} />
    </TitledCard>
  );
}
