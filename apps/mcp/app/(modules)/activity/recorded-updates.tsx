import { Badge, Card, TextLink } from "@agent-tools/design-kit";
import { z } from "zod";
import { findRun } from "../../../db/queue";
import {
  type Decision,
  findRecorded,
  listRecorded,
} from "../../../decisions/look";
import { MESSAGE_UPDATE } from "../../../messages/kinds";
import { WORKER_UPDATE } from "../../../queue/runs";
import { AgentPlace } from "../../agent-place";
import { Name, Untrusted } from "../../untrusted";
import { taskAddress } from "../tasks/task-address";
import { TaskModel } from "../tasks/task-list";
import { Relative } from "./call-row";
import styles from "./detail.module.css";

const kinds = [MESSAGE_UPDATE, WORKER_UPDATE];
const label = (kind: string) =>
  kind === WORKER_UPDATE ? "Worker update" : "Message update";

const contextSchema = z.object({
  words: z.string().optional(),
  from: z.object({ name: z.string(), returnsTo: z.string() }).optional(),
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

export const activityUpdates = (userId: string) =>
  listRecorded(userId, kinds, 20);
export const activityUpdate = (userId: string, id: string) =>
  findRecorded(userId, id, kinds);

export function RecordedUpdates({
  updates,
  now,
  timeZone,
}: {
  updates: Decision[];
  now: number;
  timeZone: string;
}) {
  if (!updates.length) return null;
  return (
    <Card title="Recorded updates" flush>
      <ul className={styles.recent}>
        {updates.map(({ id, kind, context, createdAt }) => {
          const saved = contextSchema.safeParse(context).data;
          const worker = saved?.details?.tries.at(-1);
          return (
            <li key={id}>
              <div className={styles.facts}>
                <TextLink href={`/activity/${id}`}>
                  {label(kind)}
                  {saved?.details && <Name text={saved.details.task} />}
                </TextLink>
                {worker?.model && <TaskModel model={worker.model} />}
                {saved?.from && (
                  <>
                    <Name text={saved.from.name} />
                    <AgentPlace text={saved.from.returnsTo} />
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
  update: Decision;
  now: number;
  timeZone: string;
}) {
  const { context, userId, about, kind, createdAt } = update;
  const saved = contextSchema.safeParse(context).data;
  const detail = saved?.details;
  const worker = detail?.tries.at(-1);
  const run = kind === WORKER_UPDATE ? await findRun(userId, about) : undefined;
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
          {saved?.from && (
            <>
              <Name text={saved.from.name} isWhole />
              <AgentPlace text={saved.from.returnsTo} isWhole />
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
