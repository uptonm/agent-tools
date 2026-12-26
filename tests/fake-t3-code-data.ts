import type { Access, FakeState } from "./fake-t3-code";
import { CHANGE_TOOLS } from "./fake-t3-code-changes";

/**
 * The threads, projects and models of the fake T3 Code, with every field that
 * the real one sends: packages/contracts/src/orchestratorMcp.ts and
 * orchestrationProject.ts of T3 Code 0.1.17.
 */

export const ENVIRONMENT = "be570947-7a7d-4737-a706-fd85aaad4e7f";
export const PROJECT = "6d0e2f7b-28f1-4c50-a5a4-3e2c3f0d1a11";
const AT = "2026-12-24T20:00:00.000Z";

interface Item {
  type:
    | "user_message"
    | "assistant_message"
    | "command_execution"
    | "system_notice"
    | "error";
  text: string;
  /** Its thread's only one, if it isn't said. */
  run?: string | null;
  at?: string;
}

export interface FakeThread {
  id: string;
  title: string;
  status: string;
  model: string;
  provider: string;
  level: Exclude<Access, "read-only">;
  pendingRequests: number;
  items: Item[];
  project: string;
  runs: string[];
  isArchived?: boolean;
  environment?: string;
  blockedOnThreadWait?: boolean;
  pendingBackgroundTasks?: {
    taskId: string;
    kind: string;
    awaited?: boolean;
  }[];
  pullRequests?:
    | { watching: boolean; repository?: string; number?: number }[]
    | null;
  /** What an agent that it started runs with. */
  helperLevel?: FakeThread["level"];
}

const thread = (
  id: string,
  status: string,
  items: Item[],
  more: Partial<FakeThread> = {},
): FakeThread => ({
  ...{ id, status, items, title: `Thread ${id}` },
  model: "claude-opus-5-6",
  provider: "claudeAgent",
  level: "auto",
  pendingRequests: 0,
  project: PROJECT,
  runs: ["run-1"],
  ...more,
});

const asked = (text: string): Item => ({ type: "user_message", text });
const said = (text: string): Item => ({ type: "assistant_message", text });

export const LONG = "All of it. ".repeat(3000);

export const THREADS: FakeThread[] = [
  thread("done-1", "completed", [
    asked("Fix the typo on the start page."),
    said("I'm looking for it."),
    said("Fixed. The pull request is open."),
    asked("Thanks!"),
  ]),
  thread("works-1", "running", [asked("Look at the logs.")]),
  // Its run goes on while it waits for an answer.
  thread("asks-1", "running", [asked("Tidy up."), said("May I delete this?")], {
    pendingRequests: 1,
    level: "approval-required",
  }),
  thread("waits-1", "waiting", [said("The tests are running.")]),
  thread("stopped-1", "interrupted", []),
  thread("failed-1", "failed", []),
  thread("new-1", "idle", []),
  thread("newer-1", "hibernating", []),
  thread("long-1", "completed", [said(LONG)]),
];

const CLAUDE = {
  providerInstanceId: "claudeAgent",
  driverKind: "claudeAgent",
  displayName: "Claude",
  models: [
    {
      id: "claude-opus-5-6",
      label: "Claude Opus 5.6",
      options: [
        {
          id: "effort",
          values: ["low", "medium", "high"],
          default: "medium",
        },
        { id: "fastMode", values: [true, false], default: false },
      ],
      favorite: true,
    },
    { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
  ],
  omittedModels: 3,
  // No `runtimeModes`: T3 Code only sends them for one that can't do all four.
  canRunChildTask: true,
  canRunCrossProviderChildTask: true,
  constraints: [],
};
const CODEX = {
  providerInstanceId: "codex",
  driverKind: "codex",
  displayName: null,
  models: [{ id: "gpt-5.5" }],
  // As when a company's rules for Codex forbid the rest. The last one isn't there yet.
  runtimeModes: ["approval-required", "auto", "hibernating"],
  canRunChildTask: false,
  canRunCrossProviderChildTask: false,
  constraints: ["Provider is not authenticated."],
};

const project = (id: string, title: string, more = {}) => ({
  ...{ id, title, workspaceRoot: `/home/mike/${title}` },
  repositoryIdentity: null as null | object,
  defaultModelSelection: null as null | object,
  scripts: [],
  autoPull: false,
  createdAt: AT,
  updatedAt: AT,
  ...more,
});

/** What the user adds for workers, next to their own. T3 Code doesn't tell what's switched off in it. */
const forWorkers = <Entry extends typeof CLAUDE | typeof CODEX>(
  entry: Entry,
) => ({
  ...entry,
  providerInstanceId: `${entry.providerInstanceId}-workers`,
  displayName: `${entry.displayName ?? "Codex"} for workers`,
});

export const PROVIDERS = [
  ...[CLAUDE, forWorkers(CLAUDE)],
  ...[CODEX, forWorkers(CODEX)],
];
export const linkTo = (threadId: string) =>
  `https://app.t3.codes/threads/${ENVIRONMENT}/${threadId}`;

/** More than fit on one page of 100. */
export const PROJECTS = [
  project(PROJECT, "agent-tools", {
    repositoryIdentity: {
      canonicalKey: "github.com/uptonm/agent-tools",
      locator: {
        source: "git-remote",
        remoteName: "origin",
        remoteUrl: "https://github.com/uptonm/agent-tools.git",
      },
    },
    defaultModelSelection: {
      instanceId: "claudeAgent",
      model: "claude-opus-5-6",
    },
  }),
  project("old", "old-things", { archivedAt: AT }),
  ...Array.from({ length: 118 }, (_, index) =>
    project(`p-${index}`, `folder-${index}`),
  ),
];

type Input = Record<string, unknown>;
export interface Outcome {
  success?: unknown;
  failure?: { code: string; message: string };
}
/** Who asks. */
export interface Caller {
  state: FakeState;
  token: string;
  access: Access;
  /** The most that this one request may do. */
  limit: Exclude<Access, "read-only">;
}
export interface FakeTool {
  takes: string[];
  answer(input: Input, by: Caller): Outcome;
}

/** orchestration-v2/ProjectionStore.ts, `getTimelinePage`. Without a view, it's the messages. */
const MESSAGES: readonly string[] = ["user_message", "assistant_message"];

/** mcp/OrchestratorMcpService.ts, `readThread` */
function readThread(input: Input, threads: FakeThread[]): Outcome {
  const {
    threadId,
    limit = 10,
    maxCharsPerItem = 500,
    beforePosition,
    afterPosition,
    itemId,
    textOffset = 0,
  } = input;
  const found = threads.find(({ id }) => id === threadId);
  if (!found) {
    const message = `Thread ${threadId} was not found.`;
    return { failure: { code: "thread_not_found", message } };
  }
  const { id, items } = found;
  const seen = items.filter(
    ({ type }) => input.view === "activity" || MESSAGES.includes(type),
  );
  const all = seen.map(({ type, text, run = "run-1", at = AT }, position) => {
    const offset = itemId === `item-${position}` ? Number(textOffset) : 0;
    const end = offset + Number(maxCharsPerItem);
    const isCut = text.length > end;
    return {
      ...{ position, visibility: "local", sourceThreadId: id },
      itemId: `item-${position}`,
      runId: run,
      messageId: `message-${position}`,
      createdBy: type === "user_message" ? "user" : "agent",
      creationSource: "web",
      ...{ type, status: "completed", title: null },
      text: text.slice(offset, end),
      textTruncated: isCut,
      ...(isCut && { nextTextOffset: end }),
      updatedAt: at,
    };
  });
  const matching = all.filter((item) =>
    itemId !== undefined
      ? item.itemId === itemId
      : (beforePosition === undefined ||
          item.position < Number(beforePosition)) &&
        (afterPosition === undefined || item.position > Number(afterPosition)),
  );
  const page =
    afterPosition === undefined
      ? matching.slice(-Number(limit))
      : matching.slice(0, Number(limit));
  const hasMore = matching.length > page.length;
  const run = found.status === "idle" ? null : (found.runs.at(-1) ?? null);
  return {
    success: {
      thread: {
        ...{ threadId: id, projectId: PROJECT, title: found.title },
        link: linkTo(id),
        createdBy: "agent",
        creationSource: "mcp",
        status: found.status,
        latestRunId: run,
        activeRunId: null,
        providerInstanceId: found.provider,
        model: found.model,
        runtimeMode: found.level,
        interactionMode: "default",
        linkedPullRequest: null,
        titleRegeneration: null,
        ...{ branch: null, worktreePath: null },
        ...{ parentThreadId: null, relationshipToParent: null },
        readOnly: false,
        ...{ runCount: run ? 1 : 0, itemCount: items.length },
        pendingRequestCount: found.pendingRequests,
        ...(found.pullRequests !== undefined && {
          pullRequests: found.pullRequests,
        }),
        ...{ archived: false, settled: false, settledAt: null },
        ...{ snoozed: false, snoozedUntil: null },
        ...{ createdAt: AT, updatedAt: AT },
      },
      recentRuns: [],
      items: page,
      nextPosition: null,
      hasMore,
      earlierPosition: hasMore ? (page[0]?.position ?? null) : null,
    },
  };
}

export const TOOLS: Record<string, FakeTool> = {
  ...CHANGE_TOOLS,
  t3_environment_links: {
    takes: [],
    answer: (_, { state }) => ({
      success: { environmentId: ENVIRONMENT, links: state.links },
    }),
  },
  // mcp/toolkits/environment/handlers.ts
  t3_environment_read: {
    takes: ["environmentId"],
    answer: ({ environmentId }, { state }) => ({
      success: {
        environmentId: environmentId ?? ENVIRONMENT,
        label:
          state.links.find((link) => link.environmentId === environmentId)
            ?.label ?? "workshop",
        serverVersion: "0.1.17",
        platform: { os: "linux", arch: "x64" },
        preferences: {},
      },
    }),
  },
  // mcp/OrchestratorMcpService.ts, `capabilities`
  orchestrator_capabilities: {
    takes: ["environmentId", "search", "refresh"],
    answer: ({ search }, { access, state }) => {
      const matches = ({ id = "", label = "" }) =>
        `${id} ${label}`.toLowerCase().includes(String(search).toLowerCase());
      return {
        success: {
          parentThreadId: null,
          inheritedProviderInstanceId: null,
          inheritedModel: null,
          // A sign-in that may only read is told the lowest one, too.
          runtimeMode: access === "read-only" ? "approval-required" : access,
          interactionMode: "default",
          providers: state.providers.map((provider) =>
            search
              ? {
                  ...provider,
                  models: provider.models.filter(matches),
                  omittedModels: 0,
                }
              : provider,
          ),
          features: {
            ...{ appOwnedSubagents: true, asyncPolling: true },
            ...{ cancellation: true, batchThreadCreation: true },
            ...{ threadManagement: true, incrementalThreadRead: true },
            ...{ scheduledTasks: true, maxBatchThreads: 20 },
          },
        },
      };
    },
  },
  // mcp/toolkits/project/handlers.ts
  t3_project_list: {
    takes: ["environmentId", "cursor", "limit"],
    answer: ({ cursor = 0, limit = 20 }) => {
      const end = Number(cursor) + Number(limit);
      return {
        success: {
          projects: PROJECTS.slice(Number(cursor), end),
          nextCursor: end < PROJECTS.length ? end : null,
        },
      };
    },
  },
  t3_project_read: {
    takes: ["projectId", "environmentId"],
    answer: ({ projectId }) => {
      const project = PROJECTS.find(({ id }) => id === projectId);
      return project
        ? { success: project }
        : {
            failure: {
              code: "invalid_request",
              message: "The project was not found.",
            },
          };
    },
  },
  t3_thread_read: {
    takes: [
      ...["environmentId", "threadId", "itemId", "textOffset", "view"],
      ...["afterPosition", "beforePosition", "limit", "runLimit"],
      "maxCharsPerItem",
    ],
    answer: (input, { state }) => readThread(input, state.threads),
  },
};
