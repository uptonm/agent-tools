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
  notExists,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { WORKER_RUN_TOOLS, WORKER_SPEC_TOOLS } from "../queue/tool-names";
import { settings } from "../server/settings";
import { db } from "./client";
import type { Run } from "./queue";
import { activity } from "./schema/activity";
import { agents, pauses } from "./schema/agents";
import { type ApprovalStatus, approvals } from "./schema/approvals";
import { runs } from "./schema/queue";
import { agentSignIns } from "./schema/sign-ins";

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
  /** Whether the owner approved the request itself before. */
  readonly isApproved: boolean;
}

export const sealQuestion = (
  row: Pick<Row, "userId" | "agentId" | "tool" | "id">,
  { question, state }: ServiceAsks,
  isApproved: boolean,
): string =>
  seal(
    key(),
    labelOf(row, "question"),
    JSON.stringify({ question, state, isApproved } satisfies SavedQuestion),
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
  /** Nobody can decide about it any more from then on. */
  readonly expiresAt: Date;
  readonly agentName: string;
  readonly agentReturnsTo: string;
  /** Undefined once it was deleted. */
  readonly input: unknown;
  /** What the service itself asks before it does this. All of it comes from the service, and can quote anybody. */
  readonly question: (Question & Pick<SavedQuestion, "isApproved">) | undefined;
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
    question: asked && { ...asked.question, isApproved: asked.isApproved },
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

/** Pending writes saved before 0031 can be recovered for the first day after deployment. */
export async function recoverWorkerApprovals({
  userId,
  agentId,
  id: runId,
  state,
}: Pick<Run, "userId" | "agentId" | "id" | "state">): Promise<void> {
  if (!agentId || (state !== "works" && state !== "asks")) return;
  const saved = await db()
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
  const matching = saved.filter((call) => savedWorkerRun(call) === runId);
  if (matching.length === 0) return;
  await db()
    .update(approvals)
    .set({ workerRunId: runId })
    .where(
      and(
        eq(approvals.userId, userId),
        eq(approvals.agentId, agentId),
        isNull(approvals.workerRunId),
        isWaiting,
        inArray(
          approvals.id,
          matching.map(({ id }) => id),
        ),
        exists(
          db()
            .select({ id: runs.id })
            .from(runs)
            .where(
              and(
                eq(runs.id, runId),
                eq(runs.userId, userId),
                eq(runs.agentId, agentId),
                inArray(runs.state, ["works", "asks"]),
              ),
            ),
        ),
      ),
    );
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
      retrySpecWithRun: boolean;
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
      cliSignIn: exists(
        db()
          .select({ id: agentSignIns.agentId })
          .from(agentSignIns)
          .where(
            and(
              eq(agentSignIns.userId, approvals.userId),
              eq(agentSignIns.agentId, approvals.agentId),
            ),
          ),
      ),
      encryptedInput: sql<
        string | null
      >`case when ${workerRunId} is null and (${specTool} or (${forRun !== undefined} and ${inArray(approvals.tool, WORKER_RUN_TOOLS)})) then ${encryptedInput} end`,
    })
    .from(approvals)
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
    retrySpecWithRun:
      row.status === "waiting" &&
      row.cliSignIn === true &&
      !run &&
      WORKER_SPEC_TOOLS.includes(row.tool),
  };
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
    workerRunId,
  }: Pick<SavedRequest, "userId" | "id" | "encryptedQuestion" | "workerRunId">,
  database?: Pick<ReturnType<typeof db>, "update">,
) =>
  move(
    userId,
    id,
    { status: "running", encryptedQuestion: null },
    and(
      sql`${approvals.encryptedQuestion} is not distinct from ${encryptedQuestion}::text`,
      sql`${approvals.workerRunId} is not distinct from ${workerRunId ?? null}::uuid`,
      notExists(db().select().from(pauses).where(eq(pauses.userId, userId))),
      or(
        notExists(
          db()
            .select({ id: agents.id })
            .from(agents)
            .where(
              and(eq(agents.id, approvals.agentId), isNotNull(agents.pausedAt)),
            ),
        ),
        liveWorkerRun(userId, approvals.agentId, approvals.workerRunId),
      ),
    ),
    database,
  );

export const endRequest = (
  userId: string,
  id: string,
  status: "denied" | "cancelled",
) => move(userId, id, { status, ...NOTHING_LEFT });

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
  | { status: ApprovalStatus; tool: string; result: ToolResult | undefined }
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
  return { status, tool: row.tool, result: openResult(row) };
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
  const { status, createdAt, changedAt, fetchedAt } = approvals;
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
