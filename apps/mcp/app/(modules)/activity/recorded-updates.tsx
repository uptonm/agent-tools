import { Badge, Card, TextLink } from "@agent-tools/design-kit";
import { z } from "zod";
import { findRun } from "../../../db/queue";
import {
  findRecorded,
  listRecorded,
  type PresentedDecision,
} from "../../../decisions/look";
import { MESSAGE_UPDATE } from "../../../messages/kinds";
import { WORKER_UPDATE } from "../../../queue/runs";
import { SPEC_ACCEPTED, type SpecReview } from "../../../repo-texts/review";
import { AgentPlace, AgentPortrait } from "../../agent-place";
import { Name, Untrusted } from "../../untrusted";
import { SpecReviewReceipt } from "../specs/spec-review-receipt";
import { taskAddress } from "../tasks/task-address";
import { TaskModel } from "../tasks/task-list";
import { Relative } from "./call-row";
import styles from "./detail.module.css";

const kinds = [MESSAGE_UPDATE, WORKER_UPDATE];
const label = (kind: string) =>
  kind === SPEC_ACCEPTED
    ? "Spec change accepted"
    : kind === WORKER_UPDATE
      ? "Worker update"
      : "Message update";

const contextSchema = z.object({
  words: z.string().optional(),
  from: z
    .object({
      name: z.string(),
      returnsTo: z.string(),
      picture: z.string().nullish(),
    })
    .optional(),
  details: z
    .object({
      task: z.string(),
      tries: z.array(
        z.object({ model: z.string().nullish(), words: z.string() }),
      ),
      approvalId: z.uuid().optional(),
    })
    .optional(),
});

export const activityUpdates = async (userId: string) => {
  const [updates, accepted] = await Promise.all([
    listRecorded(userId, kinds, 20),
    listRecorded(userId, [SPEC_ACCEPTED], 20, "done"),
  ]);
  return [...updates, ...accepted]
    .sort((one, other) => Number(other.createdAt) - Number(one.createdAt))
    .slice(0, 20);
};
export const activityUpdate = async (userId: string, id: string) =>
  (await findRecorded(userId, id, [...kinds, SPEC_ACCEPTED])) ??
  findRecorded(userId, id, [SPEC_ACCEPTED], "done");

export function RecordedUpdates({
  updates,
  now,
  timeZone,
}: {
  updates: PresentedDecision[];
  now: number;
  timeZone: string;
}) {
  if (!updates.length) return null;
  return (
    <Card title="Recorded updates" flush>
      <ul className={styles.recent}>
        {updates.map(({ id, kind, context, createdAt, requester }) => {
          const saved = contextSchema.safeParse(context).data;
          const worker = saved?.details?.tries.at(-1);
          const from = saved?.from ?? requester;
          return (
            <li key={id}>
              <div className={styles.facts}>
                <TextLink href={`/activity/${id}`}>
                  {label(kind)}
                  {saved?.details && <Name text={saved.details.task} />}
                  {kind === SPEC_ACCEPTED && (
                    <Name
                      text={(context as { details: SpecReview }).details.path}
                    />
                  )}
                </TextLink>
                {worker?.model && <TaskModel model={worker.model} />}
                {from && (
                  <>
                    <AgentPortrait
                      name={from.name}
                      origin={from.returnsTo}
                      picture={from.picture}
                    />
                    <Name text={from.name} />
                    <AgentPlace text={from.returnsTo} />
                  </>
                )}
              </div>
              <Relative date={createdAt} now={now} timeZone={timeZone} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export async function RecordedUpdate({
  update,
  now,
  timeZone,
}: {
  update: PresentedDecision;
  now: number;
  timeZone: string;
}) {
  const { context, userId, about, kind, createdAt } = update;
  if (kind === SPEC_ACCEPTED) {
    return (
      <Card
        title={label(kind)}
        actions={
          <TextLink href={`/approvals/${update.id}`}>Decision record</TextLink>
        }
      >
        <SpecReviewReceipt
          details={(context as { details: SpecReview }).details}
        />
      </Card>
    );
  }
  const saved = contextSchema.safeParse(context).data;
  const detail = saved?.details;
  const worker = detail?.tries.at(-1);
  const run = kind === WORKER_UPDATE ? await findRun(userId, about) : undefined;
  const from = saved?.from ?? update.requester;
  const words = worker?.words ?? saved?.words;
  return (
    <>
      <section className={styles.verdict} aria-label="Update verdict">
        <div>
          <div className={styles.facts}>
            <Badge tone="neutral">Recorded</Badge>
            <Relative date={createdAt} now={now} timeZone={timeZone} />
          </div>
          <h1 className="ls-h1">{label(kind)}</h1>
        </div>
        <div className={`${styles.facts} ${styles.metadata}`}>
          {worker?.model && <TaskModel model={worker.model} />}
          {detail &&
            (run ? (
              <TextLink href={taskAddress(run.issueId)}>
                <Name text={detail.task} />
              </TextLink>
            ) : (
              <Name text={detail.task} />
            ))}
          {from && (
            <>
              <AgentPortrait
                name={from.name}
                origin={from.returnsTo}
                picture={from.picture}
              />
              <Name text={from.name} isWhole />
              <AgentPlace text={from.returnsTo} isWhole />
            </>
          )}
          {detail?.approvalId && (
            <TextLink href={`/approvals/${detail.approvalId}`}>
              Related approval record
            </TextLink>
          )}
        </div>
      </section>
      <Card title="Recorded update" flush>
        <div className={styles.answer}>
          {words === undefined ? (
            "This update can’t be read."
          ) : (
            <Untrusted text={words} />
          )}
        </div>
      </Card>
    </>
  );
}
