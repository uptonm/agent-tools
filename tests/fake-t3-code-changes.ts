import { createHash } from "node:crypto";
import type {
  Caller,
  FakeThread,
  FakeTool,
  Outcome,
} from "./fake-t3-code-data";

/**
 * What the fake T3 Code does when somebody changes something, and how it knows
 * the same request again. Copied from T3 Code 0.1.17, from the files that each
 * part names: https://github.com/pingdotgg/t3code/tree/v0.1.17/apps/server/src
 */

const LEVELS = [
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
] as const;
type Level = (typeof LEVELS)[number];
const isAbove = (level: Level, limit: Level) =>
  LEVELS.indexOf(level) > LEVELS.indexOf(limit);

const refuse = (code: string, message: string): Outcome => ({
  failure: { code, message },
});

/** mcp/McpToolAccess.ts: before any tool that changes something looks at its input. */
const changes =
  (answer: FakeTool["answer"]): FakeTool["answer"] =>
  (input, caller) =>
    caller.access === "read-only"
      ? refuse(
          "capability_denied",
          "This tool changes the environment, and this MCP client was approved for read-only access.",
        )
      : answer(input, caller);

/** The IDs come from who asks and the request's ID, so the same request finds them again. */
const idFor = ({ token }: Caller, operation: string, requestId: unknown) =>
  `mcp:${operation}:${createHash("sha256")
    .update(JSON.stringify([`client:${token}`, requestId]))
    .digest("hex")
    .slice(0, 32)}`;

interface Launch {
  title: string;
  message: string;
  clientRequestId: string;
  modelSelection: { instanceId: string; model: string };
  runtimeMode: Level;
  projectId?: string;
  scratch?: boolean;
  workspaceStrategy?: { type: string; startFromOrigin?: boolean };
}

const SCRATCH = "scratch-project";

/** mcp/toolkits/project/handlers.ts, `launchesThread`, in the order that it checks. */
const launch = changes((input, caller) => {
  const { state, limit } = caller;
  const asked = input as unknown as Launch;
  const { instanceId, model } = asked.modelSelection;
  if (isAbove(asked.runtimeMode, limit)) {
    return refuse(
      "runtime_mode_escalation_denied",
      `Child runtime mode ${asked.runtimeMode} is broader than parent mode ${limit}.`,
    );
  }
  if (asked.scratch && (asked.projectId || asked.workspaceStrategy)) {
    return refuse(
      "invalid_request",
      "scratch:true picks its own project and folder; omit projectId and workspaceStrategy.",
    );
  }
  const projectId = asked.scratch ? SCRATCH : (asked.projectId ?? "");
  const id = idFor(caller, "launch", asked.clientRequestId);
  const answer = (thread: FakeThread): Outcome => ({
    success: {
      threadId: thread.id,
      link: state.linkTo(thread.id),
      projectId,
      modelSelection: { instanceId: thread.provider, model: thread.model },
      runId: `run:${thread.id}:1`,
      status: "starting",
    },
  });
  const launched = state.threads.find((thread) => thread.id === id);
  if (launched) {
    return launched.project === projectId
      ? answer(launched)
      : refuse(
          "invalid_request",
          "A launch retry must use the original project.",
        );
  }
  if (projectId !== SCRATCH && !state.hasProject(projectId)) {
    return refuse("invalid_request", "The project was not found.");
  }
  const provider = state.providers.find(
    ({ providerInstanceId }) => providerInstanceId === instanceId,
  );
  if (!provider) {
    return refuse(
      "invalid_request",
      `Provider instance "${instanceId}" is disabled for project ${projectId}.`,
    );
  }
  const { runtimeModes } = provider;
  if (runtimeModes && !runtimeModes.includes(asked.runtimeMode)) {
    return refuse(
      "invalid_request",
      `Provider ${instanceId} does not offer runtime mode ${asked.runtimeMode}, so it would run as approval-required. Use one of: ${runtimeModes.join(", ")}.`,
    );
  }
  if (!provider.models.some(({ id }) => id === model)) {
    return refuse(
      "model_unavailable",
      `Model ${model} is not advertised by provider ${instanceId}. Advertised: ${provider.models.map(({ id }) => id).join(", ")}.`,
    );
  }
  const thread: FakeThread = {
    ...{ id, model, provider: instanceId, project: projectId },
    ...(typeof input.environmentId === "string" && {
      environment: input.environmentId,
    }),
    title: asked.title,
    level: asked.runtimeMode,
    status: "running",
    pendingRequests: 0,
    items: [{ type: "user_message", text: asked.message }],
    runs: [`run:${id}:1`],
  };
  state.threads.push(thread);
  return answer(thread);
});

/** mcp/OrchestratorMcpService.ts, `loadScopedThread` and `assertTargetWithinLimits` in threadAccess.ts */
function findTarget({ threadId }: Record<string, unknown>, by: Caller) {
  const thread = by.state.threads.find(({ id }) => id === threadId);
  if (!thread) {
    return refuse("thread_not_found", `Thread ${threadId} was not found.`);
  }
  if (isAbove(thread.level, by.limit)) {
    return refuse(
      "runtime_mode_escalation_denied",
      `Thread "${threadId}" runs in ${thread.level}/default, above this caller's ${by.limit}/default limit.`,
    );
  }
  return thread;
}

/** orchestration-v2/ThreadManagementService.ts, `sendToThread` */
const send = changes((input, caller) => {
  const { state } = caller;
  const thread = findTarget(input, caller);
  if (!("items" in thread)) return thread;
  const text = String(input.message);
  if (thread.isArchived) {
    return refuse(
      "thread_not_sendable",
      `Thread ${thread.id} is archived and cannot receive messages.`,
    );
  }
  const messageId = idFor(caller, "thread-send", input.clientRequestId);
  const known = state.sent.get(messageId);
  if (known) return { success: known };
  const works = thread.status === "running";
  const waits = works && input.mode === "queue";
  if (!works || waits) thread.runs.push(`run:${thread.id}:${messageId}`);
  thread.items.push({ type: "user_message", text });
  thread.status = "running";
  const success = {
    threadId: thread.id,
    link: state.linkTo(thread.id),
    messageId,
    runId: thread.runs.at(-1),
    status: waits ? "queued" : "running",
    delivery: waits ? "queued" : works ? "steered" : "started",
  };
  state.sent.set(messageId, success);
  return { success };
});

/** mcp/OrchestratorMcpService.ts, `interruptThread` with `stop` */
const interrupt = changes((input, caller) => {
  const { state } = caller;
  const thread = findTarget(input, caller);
  if (!("items" in thread)) return thread;
  const commandId = idFor(caller, "thread-stop", input.clientRequestId);
  const known = state.sent.get(commandId);
  if (known) return { success: known };
  const works = thread.status === "running";
  if (works) thread.status = "interrupted";
  // It stops the thread first, and then the agents that the thread started.
  if (thread.helperLevel && isAbove(thread.helperLevel, caller.limit)) {
    return refuse(
      "runtime_mode_escalation_denied",
      `Thread helper-1 now runs in ${thread.helperLevel}/default mode, above this caller's.`,
    );
  }
  const success = {
    threadId: thread.id,
    runId: works ? thread.runs.at(-1) : null,
    status: works ? "interrupt_requested" : "no_active_run",
  };
  state.sent.set(commandId, success);
  return { success };
});

/** mcp/OrchestratorMcpService.ts, `listThreads`: only those that nobody has archived, whoever started them. */
const list: FakeTool["answer"] = (input, { state }) => {
  const part = String(input.titleContains ?? "").toLowerCase();
  const threads = state.threads
    .filter(
      (thread) =>
        !input.includeSubagents ||
        (thread.environment ?? state.environment) ===
          (input.environmentId ?? state.environment),
    )
    .filter(({ title }) => title.toLowerCase().includes(part))
    .filter(({ isArchived }) => !isArchived)
    .map((thread) => ({
      threadId: thread.id,
      projectId: thread.project,
      title: thread.title,
      link: state.linkTo(thread.id),
      status: thread.status,
      latestRunId: thread.runs.at(-1) ?? null,
      waitingForInput: thread.pendingRequests > 0,
      blockedOnThreadWait: thread.blockedOnThreadWait,
      pullRequests: thread.pullRequests,
      pendingBackgroundTasks: thread.pendingBackgroundTasks,
    }));
  const cursor = Number(input.cursor ?? 0);
  const end = cursor + Number(input.limit ?? threads.length);
  return {
    success: {
      ...{
        projectId: null,
        currentThreadId: null,
        threads: threads.slice(cursor, end),
      },
      ...{
        nextCursor: end < threads.length ? end : null,
        total: threads.length,
      },
    },
  };
};

export const CHANGING: readonly string[] = [
  "t3_thread_launch",
  "t3_thread_send",
  "t3_thread_interrupt",
];

export const CHANGE_TOOLS: Record<string, FakeTool> = {
  t3_thread_launch: {
    takes: [
      ...["environmentId", "projectId", "scratch", "reviewPullRequest"],
      ...["title", "generateTitle", "modelSelection", "runtimeMode"],
      ...["interactionMode", "workspaceStrategy", "message", "attachments"],
      ...["outputSchema", "clientRequestId", "notifyOnCompletion"],
      ...["delegatedFrom", "workflowRun"],
    ],
    answer: launch,
  },
  t3_thread_send: {
    takes: [
      ...["environmentId", "threadId", "message", "mode", "freshContext"],
      ...["outputSchema", "clientRequestId"],
    ],
    answer: send,
  },
  t3_thread_interrupt: {
    takes: [
      ...["environmentId", "threadId", "runId", "reason", "stop"],
      "clientRequestId",
    ],
    answer: interrupt,
  },
  t3_thread_list: {
    takes: [
      ...["environmentId", "projectId", "allProjects", "clientRequestId"],
      ...["statuses", "titleContains", "settled", "snoozed"],
      ...["includeSubagents", "cursor", "limit"],
    ],
    answer: list,
  },
};
