import {
  and,
  desc,
  eq,
  gt,
  inArray,
  like,
  lt,
  type SQL,
  sql,
} from "drizzle-orm";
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

export type DelegatedAnswer = ReturnType<typeof open>;

const recent = gt(approvalAnswers.answeredAt, sql`now() - interval '30 days'`);

async function recentAnswers(userId: string, items: SQL) {
  const rows = await db()
    .select()
    .from(approvalAnswers)
    .where(and(eq(approvalAnswers.userId, userId), items, recent))
    .orderBy(desc(approvalAnswers.answeredAt))
    .limit(10);
  return rows.map(open);
}

export const delegatedAnswers = (userId: string, itemId: string) =>
  recentAnswers(userId, eq(approvalAnswers.itemId, itemId));

/** Only repo spec IDs contain a slash. */
export const delegatedSpecs = (userId: string) =>
  recentAnswers(userId, like(approvalAnswers.itemId, "%/%"));

export async function delegatedDecisions(userId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, DelegatedAnswer>();
  const rows = await db()
    .selectDistinctOn([approvalAnswers.itemId])
    .from(approvalAnswers)
    .where(
      and(
        eq(approvalAnswers.userId, userId),
        inArray(approvalAnswers.itemId, ids),
        recent,
      ),
    )
    .orderBy(approvalAnswers.itemId, desc(approvalAnswers.answeredAt));
  return new Map(rows.map((row) => [row.itemId, open(row)]));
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
  return row && open(row);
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
  return new Map(rows.map((row) => [row.activityId, open(row)]));
}

export async function tidyApprovalAnswers(): Promise<void> {
  await db()
    .delete(approvalAnswers)
    .where(lt(approvalAnswers.answeredAt, sql`now() - interval '30 days'`));
}
