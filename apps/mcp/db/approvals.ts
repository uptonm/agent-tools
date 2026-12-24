import { createHmac, randomUUID } from "node:crypto";
import {
  type Service,
  seal,
  ToolError,
  type ToolResult,
  toolResultSchema,
  unseal,
} from "@agent-tools/internal";
import {
  and,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  isNotNull,
  isNull,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { settings } from "../settings";
import { db } from "./client";
import {
  type ApprovalStatus,
  activity,
  agents,
  approvals,
  pauses,
} from "./schema";

/** Somebody who looks at their phone a few times a day has seen it by then. */
export const HOURS_TO_DECIDE = 24;
/** Nothing runs this long: Vercel stops a function after 5 minutes. */
const MINUTES_TO_RUN = 10;
/** How long an answer waits for its agent, and the values of a call that may have run for the owner. */
const HOURS_KEPT = 24;
/** After the agent got the answer, in case it got lost on the way. */
const MINUTES_KEPT_ONCE_FETCHED = 60;
/** The request itself, without its values. As long as the activity log. */
const DAYS_LISTED = 30;
/** For each agent. */
const MOST_WAITING = 10;

/** One call by one agent. */
export interface AskedCall {
  readonly userId: string;
  readonly agentId: string;
  readonly service: Service;
  readonly tool: string;
  readonly input: unknown;
  readonly connection: string;
}

type Row = typeof approvals.$inferSelect;

const ago = (amount: number, unit: "minutes" | "hours" | "days") =>
  sql`now() - ${`${amount} ${unit}`}::interval`;

const isWaiting = and(
  eq(approvals.status, "waiting"),
  gt(approvals.createdAt, ago(HOURS_TO_DECIDE, "hours")),
);

/** The agent and tool are part of it, so a row that somebody changed doesn't open. */
const labelOf = (
  {
    userId,
    agentId,
    tool,
    id,
  }: Pick<Row, "userId" | "agentId" | "tool" | "id">,
  what: "input" | "result",
) => `${userId}/approval/${id}/${agentId}/${tool}/${what}`;

const now = sql`now()`;

const key = () => settings().KEY_ENCRYPTION_KEY;

const open = (row: Row, what: "input" | "result", sealed: string): unknown =>
  JSON.parse(unseal(key(), labelOf(row, what), sealed));

/** The same for the same call, whatever the order of its values. */
function digestOf({ agentId, tool, input }: AskedCall): string {
  const values = Object.entries(Object(input)).sort(([a], [b]) =>
    a < b ? -1 : 1,
  );
  return createHmac("sha256", key())
    .update(JSON.stringify(["approval", agentId, tool, values]))
    .digest("base64url");
}

/** A request for the same call that the agent has no final answer to yet. */
async function findSame(
  database: Pick<ReturnType<typeof db>, "select">,
  call: AskedCall,
): Promise<{ id: string; status: ApprovalStatus } | undefined> {
  const [same] = await database
    .select({ id: approvals.id, status: approvals.status })
    .from(approvals)
    .where(
      and(
        eq(approvals.agentId, call.agentId),
        eq(approvals.digest, digestOf(call)),
        isNull(approvals.fetchedAt),
        gt(approvals.changedAt, ago(HOURS_KEPT, "hours")),
      ),
    )
    .orderBy(desc(approvals.createdAt))
    .limit(1);
  return same;
}

export const findRequestFor = (call: AskedCall) => findSame(db(), call);

/** Saves a call, or finds the request that it repeats. Undefined when the agent has too many waiting. */
export async function saveRequest(
  call: AskedCall,
): Promise<{ id: string; status: ApprovalStatus } | undefined> {
  const { userId, agentId, service, tool, input, connection } = call;
  const row = { id: randomUUID(), userId, agentId, service, tool, connection };
  const encryptedInput = seal(
    key(),
    labelOf(row, "input"),
    JSON.stringify(input),
  );
  return db().transaction(async (transaction) => {
    // One at a time for each agent. Otherwise two could both be new, or both the last that fits.
    const [agent] = await transaction
      .select({ disconnectedAt: agents.disconnectedAt })
      .from(agents)
      .where(eq(agents.id, agentId))
      .for("no key update");
    // Meanwhile. Saved now, it would still be there when the agent is let back in.
    if (!agent || agent.disconnectedAt) {
      throw new ToolError("not_allowed", "The owner disconnected this agent.");
    }
    const same = await findSame(transaction, call);
    if (same) return same;
    const waiting = await transaction.$count(
      approvals,
      and(eq(approvals.agentId, agentId), isWaiting),
    );
    if (waiting >= MOST_WAITING) return undefined;
    await transaction
      .insert(approvals)
      .values({ ...row, digest: digestOf(call), encryptedInput });
    return { id: row.id, status: "waiting" as const };
  });
}

/** A request with its values, for the owner. */
export interface SavedRequest extends Omit<AskedCall, "input"> {
  readonly id: string;
  readonly status: ApprovalStatus;
  readonly createdAt: Date;
  readonly changedAt: Date;
  readonly agentName: string;
  readonly agentReturnsTo: string;
  /** Undefined once it was deleted. */
  readonly input: unknown;
  /** How the call went. Undefined before it ran, and once nothing says it any more. */
  readonly ending: Ending | undefined;
}

export type Ending =
  | { readonly ok: true }
  /** Why it didn't work, as the tool said it. */
  | { readonly ok: false; readonly message: string };

/** Longer than any error is when it's sealed. What a tool returned can have megabytes, such as a picture. */
const LONGEST_ERROR = 100_000;
const isLongResult = sql<boolean>`coalesce(length(${approvals.encryptedResult}) > ${LONGEST_ERROR}, false)`;

/** With the agent, and the line that the log has about the call once it ran. Only the agent gets a long result. */
const withAgent = () =>
  db()
    .select({
      row: {
        ...getTableColumns(approvals),
        encryptedResult: sql<
          string | null
        >`case when not ${isLongResult} then ${approvals.encryptedResult} end`,
      },
      isLongResult,
      agentName: agents.name,
      agentReturnsTo: agents.returnsTo,
      logged: { id: activity.id, errorMessage: activity.errorMessage },
    })
    .from(approvals)
    .innerJoin(agents, eq(agents.id, approvals.agentId))
    .leftJoin(
      activity,
      and(
        eq(activity.approvalId, approvals.id),
        // The agent's own calls, which only asked.
        sql`${activity.errorCode} is distinct from 'approval_required'`,
      ),
    );

type RowWithAgent = Awaited<ReturnType<typeof withAgent>>[number];

const openResult = (row: Row): ToolResult | undefined =>
  row.encryptedResult === null
    ? undefined
    : toolResultSchema.parse(open(row, "result", row.encryptedResult));

/** The answer is deleted long before the line in the log. An error in either counts. */
function endingOf(
  result: ToolResult | undefined,
  { logged, isLongResult }: Pick<RowWithAgent, "logged" | "isLongResult">,
): Ending | undefined {
  if (isLongResult) return { ok: true };
  const message =
    result?.ok === false ? result.error.message : logged?.errorMessage;
  if (typeof message === "string") return { ok: false, message };
  return result || logged ? { ok: true } : undefined;
}

function openRequest({
  row,
  logged,
  isLongResult,
  ...agent
}: RowWithAgent): SavedRequest {
  const { encryptedInput } = row;
  return {
    ...row,
    ...agent,
    input: encryptedInput ? open(row, "input", encryptedInput) : undefined,
    ending: endingOf(openResult(row), { logged, isLongResult }),
  };
}

export async function readRequest(
  userId: string,
  id: string,
): Promise<SavedRequest | undefined> {
  const [row] = await withAgent().where(
    and(eq(approvals.id, id), eq(approvals.userId, userId)),
  );
  return row && openRequest(row);
}

/** With these statuses, newest first, for as long as their values are kept. */
export async function listRequests(
  userId: string,
  statuses: ApprovalStatus[],
): Promise<SavedRequest[]> {
  const rows = await withAgent()
    .where(
      and(
        eq(approvals.userId, userId),
        inArray(approvals.status, statuses),
        isNotNull(approvals.encryptedInput),
      ),
    )
    .orderBy(desc(approvals.createdAt));
  return rows.map(openRequest);
}

/** How many requests the owner can still decide about. */
export const countWaiting = (userId: string): Promise<number> =>
  db().$count(approvals, and(eq(approvals.userId, userId), isWaiting));

/** What ended in the last day, newest first. */
export async function listEnded(userId: string): Promise<SavedRequest[]> {
  const rows = await withAgent()
    .where(
      and(
        eq(approvals.userId, userId),
        inArray(approvals.status, ["done", "denied", "expired", "cancelled"]),
        gt(approvals.changedAt, ago(1, "days")),
      ),
    )
    .orderBy(desc(approvals.changedAt))
    .limit(10);
  return rows.map(openRequest);
}

/** Moves a request on, once. False when it was too late, somebody else did it first, or the condition doesn't hold. */
async function move(
  userId: string,
  id: string,
  change: { status: ApprovalStatus; encryptedInput?: null },
  condition?: SQL,
): Promise<boolean> {
  const moved = await db()
    .update(approvals)
    .set({ ...change, changedAt: now })
    .where(
      and(
        eq(approvals.id, id),
        eq(approvals.userId, userId),
        isWaiting,
        condition,
      ),
    )
    .returning({ id: approvals.id });
  return moved.length === 1;
}

/**
 * Whoever gets true runs the call, and nobody else ever does. The same step
 * looks for a pause, so none can come between that look and the start.
 */
export const startRequest = (userId: string, id: string) =>
  move(
    userId,
    id,
    { status: "running" },
    notExists(db().select().from(pauses).where(eq(pauses.userId, userId))),
  );

export const endRequest = (
  userId: string,
  id: string,
  status: "denied" | "cancelled",
) => move(userId, id, { status, encryptedInput: null });

/** Also when it took so long that nobody expected it any more. */
export async function finishRequest(
  request: Pick<Row, "userId" | "agentId" | "tool" | "id">,
  result: ToolResult,
): Promise<void> {
  await db()
    .update(approvals)
    .set({
      status: "done",
      encryptedInput: null,
      encryptedResult: seal(
        key(),
        labelOf(request, "result"),
        JSON.stringify(result),
      ),
      changedAt: now,
    })
    .where(
      and(
        eq(approvals.id, request.id),
        inArray(approvals.status, ["running", "unknown"]),
      ),
    );
}

/** What came of an agent's own request. Notes that it got the answer, once there is one. */
export async function fetchAnswer(
  agentId: string,
  id: string,
): Promise<
  { status: ApprovalStatus; result: ToolResult | undefined } | undefined
> {
  const [row] = await db()
    .select()
    .from(approvals)
    .where(and(eq(approvals.id, id), eq(approvals.agentId, agentId)));
  if (!row) return undefined;
  const { status, fetchedAt } = row;
  if (!fetchedAt && status !== "waiting" && status !== "running") {
    await db()
      .update(approvals)
      .set({ fetchedAt: now })
      .where(eq(approvals.id, id));
  }
  return { status, result: openResult(row) };
}

/** Ends what an agent still asks for, with these tools or all of them. */
export async function cancelRequests(
  database: Pick<ReturnType<typeof db>, "update">,
  agentId: string,
  tools?: string[],
): Promise<void> {
  await database
    .update(approvals)
    .set({
      status: "cancelled",
      encryptedInput: null,
      changedAt: now,
    })
    .where(
      and(
        eq(approvals.agentId, agentId),
        eq(approvals.status, "waiting"),
        tools && inArray(approvals.tool, tools),
      ),
    );
}

/** Ends what ran out, and deletes what nobody needs any more. */
export async function tidyRequests(): Promise<void> {
  const { status, createdAt, changedAt, fetchedAt } = approvals;
  await db()
    .update(approvals)
    .set({ status: "expired", encryptedInput: null, changedAt: now })
    .where(
      and(
        eq(status, "waiting"),
        sql`${createdAt} <= ${ago(HOURS_TO_DECIDE, "hours")}`,
      ),
    );
  await db()
    .update(approvals)
    .set({ status: "unknown", changedAt: now })
    .where(
      and(
        eq(status, "running"),
        sql`${changedAt} < ${ago(MINUTES_TO_RUN, "minutes")}`,
      ),
    );
  await db()
    .update(approvals)
    .set({ encryptedInput: null, encryptedResult: null })
    .where(
      and(
        inArray(status, ["done", "unknown"]),
        or(
          sql`${fetchedAt} < ${ago(MINUTES_KEPT_ONCE_FETCHED, "minutes")} and ${status} = 'done'`,
          sql`${changedAt} < ${ago(HOURS_KEPT, "hours")}`,
        ),
      ),
    );
  await db()
    .delete(approvals)
    .where(sql`${changedAt} < ${ago(DAYS_LISTED, "days")}`);
}
