import { Card, TextLink } from "@agent-tools/design-kit";
import { z } from "zod";
import { asLines } from "../../../approvals/as-lines";
import type { DelegatedAnswer } from "../../../db/approval-answers";
import { AgentPlace } from "../../agent-place";
import { Name, Untrusted } from "../../untrusted";
import { ProviderModel } from "../approvals/decisions/provider-model";
import { DelegatedBy } from "../approvals/delegation";
import { TaskModel } from "../tasks/task-list";
import { answeredItem, answerSnapshot } from "./call-row";
import styles from "./detail.module.css";

const workerContext = z.object({
  task: z.string(),
  taskText: z.string().optional(),
  tries: z.array(z.object({ model: z.string(), words: z.string() })),
  savedFindings: z.string().optional(),
});

const planPools = z.array(
  z.object({
    name: z.string(),
    models: z.array(
      z.object({
        id: z.string().optional(),
        name: z.string(),
        provider: z.string().optional(),
        effort: z.string().optional(),
      }),
    ),
  }),
);

export function AnswerRecord({ answer }: { answer: DelegatedAnswer }) {
  const { words, details, choices, call } = answerSnapshot(answer.context);
  const { href, text } = answeredItem(answer);
  const worker = workerContext.safeParse(details).data;
  const { pools: rawPools, ...plan } = Object(details);
  const pools = planPools.safeParse(rawPools).data;
  const question: unknown = Object(call).serviceAsks;
  const context = asLines({
    ...(worker ? {} : { details: pools ? plan : details }),
    choices,
    question,
  });
  return (
    <Card title="Answer record" flush>
      <div className={styles.answer}>
        <div className={styles.facts}>
          <span>
            <DelegatedBy answer={answer} />
          </span>
          <AgentPlace text={answer.agentPlace} isWhole />
        </div>
        <Untrusted text={answer.answer} whole />
        {href && (
          <TextLink href={href}>
            <Name text={text} isWhole />
          </TextLink>
        )}
        {(worker || typeof words === "string" || context) && (
          <div className={styles.answerContext}>
            <h3 className={styles.contextTitle}>What they answered</h3>
            {typeof words === "string" && <Untrusted text={words} whole />}
            {worker?.tries.map(({ model, words }, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: The order is fixed in the saved answer, even for identical tries.
              <div className={styles.answerContext} key={index}>
                {model && <TaskModel model={model} />}
                <Untrusted text={words} whole />
              </div>
            ))}
            {worker?.savedFindings && (
              <Untrusted text={worker.savedFindings} whole />
            )}
            {worker && (
              <>
                <h3 className={styles.contextTitle}>
                  Task <Name text={worker.task} />
                </h3>
                {worker.taskText !== undefined && (
                  <Untrusted text={worker.taskText} whole />
                )}
              </>
            )}
            {context && <Untrusted text={context} whole />}
            {pools?.map(({ name, models }) => (
              <div className={styles.facts} key={name}>
                <Name text={`${name} pool`} />
                {models.map(({ id, name, provider, effort }) => (
                  <span
                    className={styles.facts}
                    key={id ?? `${provider}/${name}`}
                  >
                    <ProviderModel
                      name={name}
                      modelId={id}
                      provider={provider}
                    />
                    {effort && <Name text={effort} />}
                  </span>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
