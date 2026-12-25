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

export const LEVELS = [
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

/** orchestration-v2/runOutput.ts, `isProviderCommand` */
const isCommand = (text: string) =>
  /^\/(compact|logout|goal\b.*)$/is.test(text.trim());
/** The same file, `outputInstructions`, and how ProviderTurnStartService.ts adds them. */
const promptOf = (text: string, schema: unknown) =>
  schema
    ? `${text}\n\n${[
        "A program reads the result of this turn, not a person.",
        "When the work is done, call the `t3_submit_output` tool once with `json` set to JSON text matching this JSON Schema:",
        JSON.stringify(schema),
        "If you could not finish, still submit, with the fields that say so. A rejected submission names what did not fit: correct it and submit again.",
      ].join("\n")}`
    : text;
const COMMAND_RESULT =
  "A command cannot be asked for a result. Ask for it in a message.";

interface Launch {
  title: string;
  message: string;
  clientRequestId: string;
  modelSelection: { instanceId: string; model: string; options?: unknown };
  runtimeMode: Level;
  projectId?: string;
  scratch?: boolean;
  workspaceStrategy?: { type: string; startFromOrigin?: boolean };
  outputSchema?: object;
}

const SCRATCH = "scratch-project";

interface KnownModel {
  id: string;
  options?: { id: string; values: (string | boolean)[] }[];
}

/**
 * mcp/OrchestratorMcpService.ts, `validateModelOptions`. The real one also takes
 * a list. This one doesn't, because T3 Code only announces an object.
 */
function wrongOptions({ options = [] }: KnownModel, asked: unknown): string[] {
  if (Array.isArray(asked)) return ["That's a list, and not an object."];
  return Object.entries(asked ?? {}).flatMap(([id, value]) => {
    const known = options.find((option) => option.id === id);
    if (!known) {
      const names = options.map((option) => option.id).join(", ");
      return `Unknown option ${id}; supported options: ${names || "none"}.`;
    }
    return known.values.includes(value)
      ? []
      : `Option ${id} must be one of: ${known.values.join(", ")}.`;
  });
}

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
  if (asked.outputSchema && isCommand(asked.message)) {
    return refuse("invalid_request", COMMAND_RESULT);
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
  const known = provider.models.find(({ id }) => id === model);
  if (!known) {
    return refuse(
      "model_unavailable",
      `Model ${model} is not advertised by provider ${instanceId}. Advertised: ${provider.models.map(({ id }) => id).join(", ")}.`,
    );
  }
  const wrong = wrongOptions(known, asked.modelSelection.options);
  if (wrong.length > 0) {
    return refuse(
      "invalid_request",
      `Model ${model} on provider ${instanceId} rejected options: ${wrong.join(" ")}`,
    );
  }
  const thread: FakeThread = {
    ...{ id, model, provider: instanceId, project: projectId },
    title: asked.title,
    level: asked.runtimeMode,
    status: "running",
    pendingRequests: 0,
    items: [{ type: "user_message", text: asked.message }],
    prompt: promptOf(asked.message, asked.outputSchema),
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
  if (input.outputSchema && isCommand(text)) {
    return refuse("invalid_request", COMMAND_RESULT);
  }
  const messageId = idFor(caller, "thread-send", input.clientRequestId);
  const known = state.sent.get(messageId);
  if (known) return { success: known };
  const works = thread.status === "running";
  const waits =
    works && (input.mode === "queue" || Boolean(input.outputSchema));
  if (!works || waits) thread.runs.push(`run:${thread.id}:${messageId}`);
  thread.items.push({ type: "user_message", text });
  thread.prompt = promptOf(text, input.outputSchema);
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

/** mcp/OrchestratorMcpService.ts, `waitForThread`. This one never waits. */
const wait: FakeTool["answer"] = ({ threadId, runId }, { state }) => {
  const thread = state.threads.find(({ id }) => id === threadId);
  if (!thread) {
    return refuse("thread_not_found", `Thread ${threadId} was not found.`);
  }
  if (!thread.runs.includes(String(runId))) {
    return refuse(
      "run_not_found",
      `Run ${runId} was not found on thread ${threadId}.`,
    );
  }
  return {
    success: {
      ...{ threadId, runId, status: thread.status },
      timedOut: thread.status === "running",
      ...("output" in thread && { output: thread.output }),
    },
  };
};

/** mcp/OrchestratorMcpService.ts, `listThreads`: only those that nobody has archived. */
const list: FakeTool["answer"] = (input, caller) => {
  const { state } = caller;
  const id = idFor(caller, "launch", input.clientRequestId);
  const threads = state.threads
    .filter((thread) => thread.id === id && !thread.isArchived)
    .map((thread) => ({
      threadId: thread.id,
      projectId: thread.project,
      title: thread.title,
      link: state.linkTo(thread.id),
      status: thread.status,
    }));
  return {
    success: {
      ...{ projectId: null, currentThreadId: null, threads },
      ...{ nextCursor: null, total: threads.length },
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
  t3_thread_wait: {
    takes: [
      ...["environmentId", "threadId", "runId", "timeoutMs"],
      ...["untilDelegatedWorkSettled", "untilOutput"],
    ],
    answer: wait,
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
