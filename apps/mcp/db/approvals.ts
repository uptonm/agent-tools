import { createHmac, randomUUID } from "node:crypto";
import {
  type OwnPart,
  type Question,
  type Service,
  type ServiceAsks,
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
  exists,
  getTableColumns,
  gt,
  inArray,
  isNotNull,
  isNull,
  not,
  notExists,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { WORKER_RUN_TOOLS, WORKER_SPEC_TOOLS } from "../queue/tool-names";
import { settings } from "../server/settings";
import { displayName, profileJoin } from "./agent-profiles";
import { db } from "./client";
import { hasRunWaitingFor } from "./queue";
import { activity } from "./schema/activity";
import { agentProfiles } from "./schema/agent-profiles";
import { agents, pauses, signInPauses } from "./schema/agents";
import { type ApprovalStatus, approvals } from "./schema/approvals";
import { runs } from "./schema/queue";

/** Somebody who looks at their phone a few times a day has seen it by then. */
export const HOURS_TO_DECIDE = 24;
/** Nothing runs this long: Vercel stops a function after 5 minutes. */
const MINUTES_TO_RUN = 10;
/** How long an answer waits for its agent, and the values of a call that may have run for the owner. */
const HOURS_KEPT = 24;
/** After the agent got the answer, in case it got lost on the way. */
const MINUTES_KEPT_ONCE_FETCHED = 60;
const WORKER_FETCH_MINUTES = 60;
/** The request itself, without its values. As long as the activity log. */
const DAYS_LISTED = 30;
/** For each agent. */
const MOST_WAITING = 10;

/** One call by one agent. */
export interface AskedCall {
  readonly userId: string;
  readonly agentId: string;
  readonly service: Service | OwnPart;
  readonly tool: string;
  readonly input: unknown;
  readonly connection: string;
  readonly workerRunId?: string | null | undefined;
}

type Row = typeof approvals.$inferSelect;

const callFields = {
  userId: approvals.userId,
  agentId: approvals.agentId,
  tool: approvals.tool,
  id: approvals.id,
};

const ago = (amount: number, unit: "minutes" | "hours" | "days") =>
  sql`now() - ${`${amount} ${unit}`}::interval`;

const isWaiting = and(
  eq(approvals.status, "waiting"),
  gt(approvals.createdAt, ago(HOURS_TO_DECIDE, "hours")),
);

/** The request may have expired since the last cleanup. */
const isOver = sql`${approvals.status} = 'waiting' and ${approvals.createdAt} <= ${ago(HOURS_TO_DECIDE, "hours")}`;

/** The server stopped before its end was saved. */
const isLost = sql`${approvals.status} = 'running' and ${approvals.changedAt} < ${ago(MINUTES_TO_RUN, "minutes")}`;

/** Where a request stands now, also when `tidyRequests` hasn't saved that yet. For whoever only looks. */
export const statusNow = sql<ApprovalStatus | null>`case
  when ${isOver} then 'expired'
  when ${isLost} then 'unknown'
  else ${approvals.status}
end`;

/** Only requests attached to a worker run on this exact Linear issue. */
export function taskRequests(userId: string, issueId: string) {
  return db()
    .select({
      id: approvals.id,
      tool: approvals.tool,
      service: approvals.service,
      status: statusNow,
      runId: approvals.workerRunId,
      createdAt: approvals.createdAt,
    })
    .from(approvals)
    .innerJoin(
      runs,
      and(
        eq(runs.id, approvals.workerRunId),
        eq(runs.userId, userId),
        eq(runs.issueId, issueId),
      ),
    )
    .where(eq(approvals.userId, userId))
    .orderBy(desc(approvals.createdAt), desc(approvals.id));
}

type What = "input" | "result" | "question";

/** The agent and tool are part of it, so a row that somebody changed doesn't open. */
const labelOf = (
  {
    userId,
    agentId,
    tool,
    id,
  }: Pick<Row, "userId" | "agentId" | "tool" | "id">,
  what: What,
) => `${userId}/approval/${id}/${agentId}/${tool}/${what}`;

const now = sql`now()`;

const key = () => settings().KEY_ENCRYPTION_KEY;

const liveWorkerRun = (
  userId: string,
  agentId: string | SQLWrapper,
  runId: string | SQLWrapper,
) =>
  exists(
    db()
      .select({ id: runs.id })
      .from(runs)
      .where(
        and(
          eq(runs.id, runId),
          eq(runs.userId, userId),
          or(isNull(runs.agentId), eq(runs.agentId, agentId)),
          inArray(runs.state, ["works", "asks"]),
        ),
      ),
  );

const open = (
  row: Pick<Row, "userId" | "agentId" | "tool" | "id">,
  what: What,
  sealed: string,
): unknown => JSON.parse(unseal(key(), labelOf(row, what), sealed));

/** The same for the same call, whatever the order of its values. */
function digestOf({
  agentId,
  tool,
  input,
}: Pick<AskedCall, "agentId" | "tool" | "input">): string {
  const values = Object.entries(Object(input)).sort(([a], [b]) =>
    a < b ? -1 : 1,
  );
  return createHmac("sha256", key())
    .update(JSON.stringify(["approval", agentId, tool, values]))
    .digest("base64url");
}

/** What the service asked, and how to go on from there. */
interface SavedQuestion {
  readonly question: Question;
  /** What `ToolContext.answer` takes back with a yes. */
  readonly state: string;
  /** Whether the owner or their delegate approved the request itself before. */
  readonly isApproved: boolean;
  /** The delegated approval that led to this question, independent of its eventual answer. */
  readonly approvedByActivityId?: string | undefined;
}

export const sealQuestion = (
  row: Pick<Row, "userId" | "agentId" | "tool" | "id">,
  { question, state }: ServiceAsks,
  isApproved: boolean,
  approvedByActivityId?: string,
): string =>
  seal(
    key(),
    labelOf(row, "question"),
    JSON.stringify({
      question,
      state,
      isApproved,
      approvedByActivityId,
    } satisfies SavedQuestion),
  );

/** Deleted together, as soon as a request can't run any more. */
export const NOTHING_LEFT = { encryptedInput: null, encryptedQuestion: null };

interface SameRequest {
  readonly id: string;
  readonly status: ApprovalStatus;
  /** Whether it was saved just now, so the owner doesn't know about it yet. */
  readonly isNew?: boolean;
}

type ComparedCall = Pick<
  AskedCall,
  "userId" | "agentId" | "tool" | "input" | "workerRunId"
>;

/** A request for the same call that the agent has no final answer to yet. */
async function findSame(
  database: Pick<ReturnType<typeof db>, "select">,
  call: ComparedCall,
) {
  const { userId, agentId, tool, workerRunId } = call;
  // Queue writes already include the run in the digest, even before workerRunId existed.
  const comparesRun = WORKER_SPEC_TOOLS.includes(tool);
  const scope = comparesRun ? workerRunId : undefined;
  const [same] = await database
    .select({
      id: approvals.id,
      status: approvals.status,
      workerRunId: approvals.workerRunId,
    })
    .from(approvals)
    .where(
      and(
        eq(approvals.userId, userId),
        eq(approvals.agentId, agentId),
        eq(approvals.digest, digestOf(call)),
        scope
          ? eq(approvals.workerRunId, scope)
          : comparesRun
            ? isNull(approvals.workerRunId)
            : undefined,
        isNull(approvals.fetchedAt),
        gt(approvals.changedAt, ago(HOURS_KEPT, "hours")),
      ),
    )
    .orderBy(desc(approvals.createdAt))
    .limit(1);
  return same;
}

/** The verified run also lets a paused worker pick up a reply saved before run scoping. */
async function bindWorkerRun(
  database: Pick<ReturnType<typeof db>, "update">,
  call: ComparedCall,
  same: SameRequest & { workerRunId: string | null },
) {
  const { userId, agentId, tool, workerRunId } = call;
  if (
    !workerRunId ||
    same.workerRunId !== null ||
    !WORKER_RUN_TOOLS.includes(tool)
  )
    return;
  await database
    .update(approvals)
    .set({ workerRunId })
    .where(
      and(
        eq(approvals.id, same.id),
        isNull(approvals.workerRunId),
        liveWorkerRun(userId, agentId, workerRunId),
      ),
    );
}

export async function findRequestFor(call: ComparedCall) {
  const database = db();
  const same = await findSame(database, call);
  if (same) await bindWorkerRun(database, call, same);
  return same;
}

/**
 * Saves a call, or finds the request that it repeats. Undefined when the agent
 * has too many waiting. `asks` is for one that didn't have to be approved
 * here, until the service itself asked.
 */
export async function saveRequest(
  call: AskedCall,
  asks?: ServiceAsks,
): Promise<SameRequest | undefined> {
  const { userId, agentId, service, tool, input, connection, workerRunId } =
    call;
  const row = {
    id: randomUUID(),
    userId,
    agentId,
    service,
    tool,
    connection,
    workerRunId,
  };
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
    if (same) {
      await bindWorkerRun(transaction, call, same);
      return same;
    }
    const waiting = await transaction.$count(
      approvals,
      and(eq(approvals.agentId, agentId), isWaiting),
    );
    if (waiting >= MOST_WAITING) return undefined;
    await transaction.insert(approvals).values({
      ...row,
      digest: digestOf(call),
      encryptedInput,
      encryptedQuestion: asks && sealQuestion(row, asks, false),
    });
    return { id: row.id, status: "waiting" as const, isNew: true };
  });
}

/** A request with its values, for the owner. */
export interface SavedRequest extends Omit<AskedCall, "input"> {
  readonly id: string;
  readonly status: ApprovalStatus;
  readonly createdAt: Date;
  readonly changedAt: Date;
  readonly revision: string;
  readonly delegatedActivityId: string | null;
  /** Nobody can decide about it any more from then on. */
  readonly expiresAt: Date;
  readonly agentName: string;
  readonly agentPicture: string | null;
  readonly agentReturnsTo: string;
  /** Undefined once it was deleted. */
  readonly input: unknown;
  /** What the service itself asks before it does this. All of it comes from the service, and can quote anybody. */
  readonly question:
    | (Question & Pick<SavedQuestion, "isApproved" | "approvedByActivityId">)
    | undefined;
  /** Goes back to the service with a yes. Not for a page. */
  readonly questionState: string | undefined;
  /** To start only what was read. */
  readonly encryptedQuestion: string | null;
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
      revision: sql<string>`${approvals.changedAt}::text`,
      agentName: displayName,
      // Send each picture once per result, even for a day of calls.
      agentPicture: sql<string | null>`case when row_number() over
        (partition by ${approvals.agentId}) = 1 then ${agentProfiles.picture} end`,
      agentReturnsTo: agents.returnsTo,
      logged: { id: activity.id, errorMessage: activity.errorMessage },
    })
    .from(approvals)
    .innerJoin(agents, eq(agents.id, approvals.agentId))
    .leftJoin(agentProfiles, profileJoin)
    .leftJoin(
      activity,
      and(
        eq(activity.approvalId, approvals.id),
        // The agent's own calls, which only asked.
        sql`${activity.errorCode} is distinct from 'approval_required'`,
      ),
    );

type RowWithAgent = Awaited<ReturnType<typeof withAgent>>[number];

function restorePictures(rows: RowWithAgent[]) {
  const pictures = new Map(
    rows.flatMap(({ row, agentPicture }) =>
      agentPicture === null ? [] : [[row.agentId, agentPicture] as const],
    ),
  );
  for (const item of rows)
    item.agentPicture = pictures.get(item.row.agentId) ?? null;
}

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

const openQuestion = (row: Row): SavedQuestion | undefined =>
  row.encryptedQuestion === null
    ? undefined
    : (open(row, "question", row.encryptedQuestion) as SavedQuestion);

function openRequest({
  row,
  logged,
  isLongResult,
  ...agent
}: RowWithAgent): SavedRequest {
  const { encryptedInput, createdAt } = row;
  const asked = openQuestion(row);
  return {
    ...row,
    ...agent,
    expiresAt: new Date(createdAt.getTime() + HOURS_TO_DECIDE * 3_600_000),
    question: asked && {
      ...asked.question,
      isApproved: asked.isApproved,
      approvedByActivityId: asked.approvedByActivityId,
    },
    questionState: asked?.state,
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

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type SealedCall = Pick<
  Row,
  "userId" | "agentId" | "tool" | "id" | "encryptedInput"
>;

function savedWorkerRun(row: SealedCall): string | undefined {
  if (!row.encryptedInput) return;
  const { run } = Object(open(row, "input", row.encryptedInput));
  if (typeof run === "string" && UUID.test(run)) return run.toLowerCase();
}

/** Older pending writes can be recovered for the first day after worker approvals start storing run IDs. */
export async function recoverWorkerApprovals(
  userId: string,
  agentId: string,
  database: Pick<ReturnType<typeof db>, "select" | "update"> = db(),
): Promise<void> {
  const saved = await database
    .select({ ...callFields, encryptedInput: approvals.encryptedInput })
    .from(approvals)
    .where(
      and(
        eq(approvals.userId, userId),
        eq(approvals.agentId, agentId),
        isNull(approvals.workerRunId),
        inArray(approvals.tool, WORKER_RUN_TOOLS),
        isWaiting,
      ),
    );
  for (const call of saved) {
    const run = savedWorkerRun(call);
    if (!run) continue;
    await database
      .update(approvals)
      .set({ workerRunId: run })
      .where(
        and(
          eq(approvals.id, call.id),
          isNull(approvals.workerRunId),
          isWaiting,
          exists(
            database
              .select({ id: runs.id })
              .from(runs)
              .where(
                and(
                  eq(runs.id, run),
                  eq(runs.userId, userId),
                  eq(runs.agentId, agentId),
                  inArray(runs.state, ["works", "asks"]),
                ),
              ),
          ),
        ),
      );
  }
}

/**
 * Where one of this owner's requests stands, which tool it's for and which
 * agent asked. Nothing of what the call says or what came of it. Undefined
 * when they have none with this ID.
 */
export async function findAsked(
  userId: string,
  id: string,
  forRun?: string,
): Promise<
  | {
      status: ApprovalStatus;
      tool: string;
      agentId: string;
      workerRunId: string | null;
      delegatedActivityId: string | null;
      changedAt: Date;
      hasResult: boolean;
      unscopedSpec: boolean;
      signInPaused: boolean;
    }
  | undefined
> {
  if (!UUID.test(id)) return undefined;
  const { status, workerRunId, encryptedInput } = approvals;
  const specTool = inArray(approvals.tool, WORKER_SPEC_TOOLS);
  const [row] = await db()
    .select({
      ...callFields,
      status,
      workerRunId,
      pausedAt: agents.pausedAt,
      signInsPausedSince: signInPauses.since,
      delegatedActivityId: approvals.delegatedActivityId,
      changedAt: approvals.changedAt,
      hasResult: sql<boolean>`${approvals.encryptedResult} is not null`,
      encryptedInput: sql<
        string | null
      >`case when ${workerRunId} is null and (${specTool} or (${forRun !== undefined} and ${inArray(approvals.tool, WORKER_RUN_TOOLS)})) then ${encryptedInput} end`,
    })
    .from(approvals)
    .innerJoin(agents, eq(agents.id, approvals.agentId))
    .leftJoin(signInPauses, eq(signInPauses.userId, approvals.userId))
    .where(and(eq(approvals.id, id), eq(approvals.userId, userId)));
  if (!row) return undefined;
  const run = row.workerRunId ?? savedWorkerRun(row);
  if (forRun !== undefined) {
    if (
      (run || WORKER_RUN_TOOLS.includes(row.tool)) &&
      run !== forRun.toLowerCase()
    )
      return undefined;
  }
  return {
    status: row.status,
    tool: row.tool,
    agentId: row.agentId,
    workerRunId: row.workerRunId,
    delegatedActivityId: row.delegatedActivityId,
    changedAt: row.changedAt,
    hasResult: row.hasResult,
    unscopedSpec: !run && WORKER_SPEC_TOOLS.includes(row.tool),
    signInPaused: row.pausedAt !== null || row.signInsPausedSince !== null,
  };
}

/** Keeps the outcome available to its original requester after the worker is told. */
export async function keepWorkerReceipt(
  userId: string,
  id: string,
): Promise<void> {
  await db()
    .update(approvals)
    .set({
      workerFetchUntil: sql`greatest(${approvals.workerFetchUntil}, now() + ${`${WORKER_FETCH_MINUTES} minutes`}::interval)`,
    })
    .where(and(eq(approvals.userId, userId), eq(approvals.id, id)));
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
  restorePictures(rows);
  return rows.map(openRequest);
}

/** How many requests the owner can still decide about. */
export const countWaiting = (userId: string): Promise<number> =>
  db().$count(approvals, and(eq(approvals.userId, userId), isWaiting));

/** The offline overview only needs the identity and time of each pending call. */
export function listWaitingCallNames(userId: string) {
  return db()
    .select({
      id: approvals.id,
      service: approvals.service,
      tool: approvals.tool,
      createdAt: approvals.createdAt,
    })
    .from(approvals)
    .where(
      and(
        eq(approvals.userId, userId),
        isWaiting,
        isNotNull(approvals.encryptedInput),
      ),
    )
    .orderBy(desc(approvals.createdAt));
}

/** What ended in the last day, newest first. */
export async function listEnded(userId: string): Promise<SavedRequest[]> {
  const deadline = sql`${approvals.createdAt} + ${`${HOURS_TO_DECIDE} hours`}::interval`;
  const endedAt = sql`case when ${isOver} then ${deadline} else ${approvals.changedAt} end`;
  const rows = await withAgent()
    .where(
      and(
        eq(approvals.userId, userId),
        or(
          inArray(approvals.status, ["done", "denied", "expired", "cancelled"]),
          isOver,
        ),
        gt(endedAt, ago(1, "days")),
      ),
    )
    .orderBy(desc(endedAt));
  restorePictures(rows);
  return rows.map((row) => {
    const request = openRequest(row);
    return request.status === "waiting"
      ? { ...request, status: "expired", changedAt: request.expiresAt }
      : request;
  });
}

/**
 * Moves a request on, once, and says when that was. Undefined when it was too
 * late, somebody else did it first, or the condition doesn't hold.
 */
async function move(
  userId: string,
  id: string,
  change: {
    status: ApprovalStatus;
    encryptedInput?: null;
    encryptedQuestion: null;
    delegatedActivityId?: string | null;
  },
  condition?: SQL,
  database: Pick<ReturnType<typeof db>, "update"> = db(),
): Promise<string | undefined> {
  const [moved] = await database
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
    // As text, because a Date is less exact than Postgres.
    .returning({ at: sql<string>`${approvals.changedAt}::text` });
  return moved?.at;
}

/**
 * Starts what was read, with the question that was open then, or none. Whoever
 * gets the time of the start runs the call, and nobody else ever does. The
 * question is used up with that, so no answer counts twice. The same step
 * looks for a pause, so none can come between that look and the start.
 */
export const startRequest = (
  {
    userId,
    id,
    encryptedQuestion,
    revision,
    workerRunId,
  }: Pick<
    SavedRequest,
    "userId" | "id" | "encryptedQuestion" | "workerRunId"
  > & {
    revision?: string;
  },
  database?: Pick<ReturnType<typeof db>, "update">,
  delegatedActivityId: string | null = null,
) =>
  move(
    userId,
    id,
    { status: "running", encryptedQuestion: null, delegatedActivityId },
    and(
      sql`${approvals.encryptedQuestion} is not distinct from ${encryptedQuestion}::text`,
      revision === undefined
        ? undefined
        : sql`${approvals.changedAt} = ${revision}::timestamptz`,
      sql`${approvals.workerRunId} is not distinct from ${workerRunId ?? null}::uuid`,
      notExists(db().select().from(pauses).where(eq(pauses.userId, userId))),
      or(
        and(
          notExists(
            db()
              .select()
              .from(signInPauses)
              .where(eq(signInPauses.userId, userId)),
          ),
          notExists(
            db()
              .select({ id: agents.id })
              .from(agents)
              .where(
                and(
                  eq(agents.id, approvals.agentId),
                  isNotNull(agents.pausedAt),
                ),
              ),
          ),
        ),
        liveWorkerRun(userId, approvals.agentId, approvals.workerRunId),
      ),
    ),
    database,
  );

/** A delegated no counts only for the exact waiting revision it answered. */
export const denySeen = (
  { userId, id, revision }: SavedRequest,
  transaction: Pick<ReturnType<typeof db>, "update">,
  delegatedActivityId: string,
) =>
  move(
    userId,
    id,
    { status: "denied", ...NOTHING_LEFT, delegatedActivityId },
    sql`${approvals.changedAt} = ${revision}::timestamptz`,
    transaction,
  );

export const endRequest = (
  userId: string,
  id: string,
  status: "denied" | "cancelled",
) => move(userId, id, { status, ...NOTHING_LEFT, delegatedActivityId: null });

/** Also when it took so long that nobody expected it any more. */
export async function finishRequest(
  request: Pick<Row, "userId" | "agentId" | "tool" | "id">,
  result: ToolResult,
): Promise<void> {
  await db()
    .update(approvals)
    .set({
      status: "done",
      ...NOTHING_LEFT,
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
  workerRunId?: string,
  onlyWorker = false,
): Promise<
  | {
      status: ApprovalStatus;
      tool: string;
      result: ToolResult | undefined;
      delegatedActivityId: string | null;
    }
  | undefined
> {
  const [row] = await db()
    .select()
    .from(approvals)
    .where(
      and(
        eq(approvals.id, id),
        eq(approvals.agentId, agentId),
        workerRunId
          ? or(
              eq(approvals.workerRunId, workerRunId),
              onlyWorker ? undefined : isNull(approvals.workerRunId),
            )
          : undefined,
      ),
    );
  if (!row) return undefined;
  const { status, fetchedAt } = row;
  if (!fetchedAt && status !== "waiting" && status !== "running") {
    await db()
      .update(approvals)
      .set({ fetchedAt: now })
      .where(eq(approvals.id, id));
  }
  return {
    status,
    tool: row.tool,
    result: openResult(row),
    delegatedActivityId: row.delegatedActivityId,
  };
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
      ...NOTHING_LEFT,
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
  const { status, createdAt, changedAt, fetchedAt, workerFetchUntil } =
    approvals;
  const hasWorker = hasRunWaitingFor(approvals.userId, approvals.id);
  const fetchWindow = sql<boolean>`coalesce(${workerFetchUntil} > now(), false)`;
  await db()
    .update(approvals)
    .set({ status: "expired", ...NOTHING_LEFT, changedAt: now })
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
    .set({ ...NOTHING_LEFT, encryptedResult: null })
    .where(
      and(
        inArray(status, ["done", "unknown"]),
        // Rewriting an already cleared row changes its page version.
        or(
          isNotNull(approvals.encryptedInput),
          isNotNull(approvals.encryptedQuestion),
          isNotNull(approvals.encryptedResult),
        ),
        or(
          sql`${fetchedAt} < ${ago(MINUTES_KEPT_ONCE_FETCHED, "minutes")} and ${status} = 'done'`,
          sql`${changedAt} < ${ago(HOURS_KEPT, "hours")}`,
        ),
        not(fetchWindow),
        or(not(eq(status, "done")), isNotNull(fetchedAt), notExists(hasWorker)),
      ),
    );
  await db()
    .delete(approvals)
    .where(
      and(
        sql`${changedAt} < ${ago(DAYS_LISTED, "days")}`,
        notExists(hasWorker),
        not(fetchWindow),
      ),
    );
}
