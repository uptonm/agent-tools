import { and, desc, eq, gt, inArray, like, type SQL, sql } from "drizzle-orm";
import { agentIdentities, pictureLink } from "./agent-profiles";
import { db } from "./client";
import { approvalAnswers } from "./schema/approval-answers";
import { openValues, sealValues } from "./sealed-values";

export type AnswerTransaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

export type SaveDelegation = (transaction: AnswerTransaction) => Promise<void>;

type Row = typeof approvalAnswers.$inferSelect;
type Where = Pick<Row, "userId" | "activityId" | "itemId" | "agentId">;
type Contents = {
  readonly agentName: string;
  readonly agentPlace: string;
  readonly answer: string;
  readonly context: string;
};

const labelOf = ({ userId, activityId, itemId, agentId }: Where) =>
  JSON.stringify(["approval-answer", userId, activityId, itemId, agentId]);

export async function recordDelegation(
  transaction: AnswerTransaction,
  where: Where,
  contents: Contents,
): Promise<void> {
  await transaction.insert(approvalAnswers).values({
    ...where,
    encryptedAnswer: sealValues(labelOf(where), contents),
  });
}

function open(row: Row) {
  const {
    agentName = "",
    agentPlace = "",
    answer = "",
    context = "",
  } = openValues(labelOf(row), row.encryptedAnswer);
  const { encryptedAnswer: _, ...where } = row;
  return { ...where, agentName, agentPlace, answer, context };
}

export type DelegatedAnswer = ReturnType<typeof open> & {
  readonly agentPicture?: string | null | undefined;
};

export function delegatedIdentity({
  agentId,
  agentName,
  agentPicture,
}: DelegatedAnswer) {
  const pictureUrl = pictureLink(agentId, agentPicture);
  return { by: agentName, ...(pictureUrl && { pictureUrl }) };
}

async function currentAnswers(
  userId: string,
  rows: Row[],
): Promise<DelegatedAnswer[]> {
  const agents = await agentIdentities(
    userId,
    rows.map(({ agentId }) => agentId),
  );
  return rows.map((row) => {
    const answer = open(row);
    const agent = agents.get(row.agentId);
    return agent
      ? {
          ...answer,
          agentName: agent.name,
          agentPlace: agent.returnsTo,
          agentPicture: agent.picture,
        }
      : answer;
  });
}

const recent = gt(approvalAnswers.answeredAt, sql`now() - interval '30 days'`);

async function answersFor(userId: string, ...items: SQL[]) {
  const rows = await db()
    .select()
    .from(approvalAnswers)
    .where(and(eq(approvalAnswers.userId, userId), ...items))
    .orderBy(desc(approvalAnswers.answeredAt))
    .limit(10);
  return currentAnswers(userId, rows);
}

export const delegatedAnswers = (userId: string, itemId: string) =>
  answersFor(userId, eq(approvalAnswers.itemId, itemId));

/** Only repo spec IDs contain a slash. */
export const delegatedSpecs = (userId: string) =>
  answersFor(userId, like(approvalAnswers.itemId, "%/%"), recent);

export async function delegatedDecisions(userId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, DelegatedAnswer>();
  const rows = await db()
    .selectDistinctOn([approvalAnswers.itemId])
    .from(approvalAnswers)
    .where(
      and(
        eq(approvalAnswers.userId, userId),
        inArray(approvalAnswers.itemId, ids),
      ),
    )
    .orderBy(approvalAnswers.itemId, desc(approvalAnswers.answeredAt));
  return new Map(
    (await currentAnswers(userId, rows)).map((row) => [row.itemId, row]),
  );
}

export async function delegatedAnswer(userId: string, activityId: string) {
  const [row] = await db()
    .select()
    .from(approvalAnswers)
    .where(
      and(
        eq(approvalAnswers.userId, userId),
        eq(approvalAnswers.activityId, activityId),
      ),
    );
  return row && (await currentAnswers(userId, [row]))[0];
}

export async function delegatedActivity(userId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, DelegatedAnswer>();
  const rows = await db()
    .select()
    .from(approvalAnswers)
    .where(
      and(
        eq(approvalAnswers.userId, userId),
        inArray(approvalAnswers.activityId, ids),
      ),
    );
  return new Map(
    (await currentAnswers(userId, rows)).map((row) => [row.activityId, row]),
  );
}
