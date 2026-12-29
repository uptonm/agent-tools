import { randomUUID } from "node:crypto";
import {
  definePlannedTool,
  defineTool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { agentIdentity } from "../db/agent-profiles";
import {
  approvals,
  endedRuns,
  failedTries,
  findRun,
  latestTaskPull,
  openTaskRun,
  readSettings,
  rememberWorkerTask,
} from "../db/queue";
import { type TaskSession, taskSessions } from "../db/task-sessions";
import { waitingAbout } from "../decisions/ask";
import { creationByline } from "./creation-byline";
import {
  catalogTask,
  catalogTaskDependencies,
  draftProject,
  draftTask,
  readPickupIssue,
  searchCatalog,
} from "./linear";
import { standOf, taskStanding } from "./overview";
import { TASK_PAUSED } from "./runs";
import { hasCurrentYes, isResearch, MOST_TEXT } from "./text";
import { CREATE_TASK, GET_TASK, SEARCH_TASKS } from "./tool-names";

const text = () => z.string().trim().min(1);
const runId = z
  .uuid()
  .optional()
  .describe("For a queue worker, the ID of your own active run.");
const contextOf = (context: ToolContext) => Promise.resolve(context);
type Caller = Pick<ToolContext, "userId" | "calledBy">;

export async function workerRun(
  { userId, calledBy }: Caller,
  run: string | undefined,
) {
  if (!calledBy || !("agentId" in calledBy)) {
    throw new ToolError("not_allowed", "Use an agent sign-in.");
  }
  if (!calledBy.onMachine && run === undefined) return undefined;
  const own =
    calledBy.onMachine && run && (await findRun(userId, run, calledBy.agentId));
  if (!own || !["works", "asks"].includes(own.state)) {
    throw new ToolError("not_allowed", "Use your own active queue run.");
  }
  return own;
}

const getInput = z.strictObject({
  task: text().max(100).describe("Exact Linear task number or ID."),
  run: runId,
});

async function getTask(
  { task: ref, run }: z.output<typeof getInput>,
  context: Caller,
) {
  if (run !== undefined) {
    const own = await workerRun(context, run);
    if (ref !== own?.task && ref !== own?.issueId) {
      throw new ToolError("not_allowed", "Use the task from your own run.");
    }
  }
  const { userId } = context;
  const detail = await catalogTask(userId, ref);
  const task = detail?.task;
  if (!task || (ref !== task.id && ref !== task.identifier)) {
    throw new ToolError(
      "not_found",
      "There is no task with that number or ID.",
    );
  }
  const [
    saved,
    { projects },
    open,
    history,
    dependencies,
    held,
    failed,
    earlierPull,
    sessions,
  ] = await Promise.all([
    approvals(userId, [task.id]),
    readSettings(userId),
    openTaskRun(userId, task.id),
    endedRuns(userId, task.id),
    catalogTaskDependencies(userId, task.id),
    waitingAbout(userId, TASK_PAUSED, undefined, task.id),
    failedTries(userId),
    latestTaskPull(userId, task.id),
    taskSessions(userId, task.id),
  ]);
  const yes = saved.get(task.id);
  const approved = yes?.addedByRunId === null && hasCurrentYes(task, yes);
  const plan = projects.find(({ id }) => id === task.plan);
  const latest = open ?? history[0];
  const runStatus = latest && { state: standOf(latest) ?? latest.state };
  const pull = open?.pullRequest ? open : earlierPull;
  const datedSession = ({ startedAt, endedAt, ...session }: TaskSession) => ({
    ...session,
    startedAt: startedAt?.toISOString() ?? null,
    endedAt: endedAt?.toISOString() ?? null,
  });
  return {
    id: task.id,
    task: task.identifier,
    approved,
    ...(approved && {
      title: task.title,
      description: task.description,
      url: task.url,
    }),
    state: task.state,
    archived: task.isGone,
    sessions: {
      count: sessions.count,
      current: sessions.current && datedSession(sessions.current),
      history: sessions.history.map(datedSession),
    },
    labels: task.labels,
    ...dependencies,
    waitsFor: task.waitsFor,
    project: task.project,
    queue: {
      plan: plan?.id ?? null,
      repo: plan?.repo ?? null,
      state: plan
        ? taskStanding(
            task,
            yes,
            open,
            held.has(task.id),
            failed.get(task.id) ?? 0,
          )
        : "not in queue",
      needsTaskApproval: !approved,
      run: runStatus ?? null,
      pullRequest: pull && {
        url: pull.pullRequest,
        runState: pull.state,
        outcome: pull.stops,
      },
    },
  };
}

const searchInput = z.strictObject({
  query: text().max(200).describe("Words to find in Linear."),
  kind: z.enum(["task", "project"]).default("task"),
  limit: z.number().int().min(1).max(50).default(20),
  pageToken: text().max(2048).optional(),
});

export const isTaskCatalogRead = (name: string) =>
  name === GET_TASK || name === SEARCH_TASKS;
export const taskCatalogAnswer = (
  name: string,
  input: unknown,
  {
    userId,
    agentId,
    onMachine,
  }: {
    userId: string;
    agentId?: string | undefined;
    onMachine?: true | undefined;
  },
) =>
  name === GET_TASK
    ? getTask(getInput.parse(input), {
        userId,
        calledBy: agentId
          ? { agentId, ...(onMachine && { onMachine }) }
          : undefined,
      })
    : searchCatalog(userId, searchInput.parse(input));

const getTaskTool = defineTool({
  name: GET_TASK,
  description:
    "Read a Linear task by exact task number or ID. Includes the full currently approved text, labels, state, dependencies in both directions, project, latest queue run and pull request, and recorded T3 sessions.",
  effect: "read",
  startsOff: true,
  input: getInput,
  run: getTask,
});

const searchTasksTool = defineTool({
  name: SEARCH_TASKS,
  description:
    "Search Linear tasks or projects, including ones outside the queue. Returns matching titles and references. Use tasks_get_task for approved task text.",
  effect: "read",
  startsOff: true,
  input: searchInput,
  run: (input, { userId }) => searchCatalog(userId, input),
});

export async function byline(
  { userId, calledBy }: Caller,
  run?: { task: string },
) {
  if (!calledBy || !("agentId" in calledBy)) {
    throw new ToolError("not_allowed", "Use an agent sign-in.");
  }
  const identity = await agentIdentity(userId, calledBy.agentId);
  return creationByline(identity?.name ?? calledBy.agentId, run);
}

const createTaskTool = definePlannedTool(
  {
    name: CREATE_TASK,
    effect: "write",
    startsOff: true,
    careful: false,
    description:
      "Create an unapproved Linear task, idea or spike with Difficulty, optional Sensitive, and blockers. A worker can add work only to its run's plan. Needs confirm: true.",
    input: z.strictObject({
      title: text().max(200),
      description: text()
        .max(MOST_TEXT - 300)
        .describe("Full task text in Markdown."),
      kind: z.enum(["task", "idea", "spike"]).default("task"),
      difficulty: z.enum(["Light", "Standard", "Hard"]),
      sensitive: z.boolean().default(false),
      team: text()
        .max(100)
        .optional()
        .describe(
          "Linear team key or ID. Defaults to the configured team or the worker's team.",
        ),
      project: text()
        .max(200)
        .describe(
          "Exact project name or ID from tasks_create_project or tasks_search.",
        ),
      blockers: text()
        .max(1000)
        .optional()
        .describe(
          "Comma-separated Linear task numbers or IDs that must finish first.",
        ),
      run: runId,
    }),
    privateInputs: ["description"],
    action: ({ title, project }) =>
      `create "${title}" in the Linear project "${project}"`,
    async plan({ run, blockers, ...input }, context) {
      const own = await workerRun(context, run);
      const { userId } = context;
      const refs = blockers?.split(",").map((ref) => ref.trim()) ?? [];
      if (refs.length > 20 || refs.includes("")) {
        throw new ToolError(
          "invalid_input",
          "Give up to 20 comma-separated blocker references.",
        );
      }
      let scope: { projectId: string; teamId: string } | undefined;
      if (own) {
        if (own.reads || isResearch(own.version)) {
          throw new ToolError(
            "not_allowed",
            "Only a builder can add a task to its plan.",
          );
        }
        const issue = await readPickupIssue(userId, own.issueId);
        const { projects } = await readSettings(userId);
        if (
          issue?.plan !== own.plan ||
          !projects.some(({ id }) => id === own.plan)
        ) {
          throw new ToolError(
            "not_allowed",
            "Your task and its plan must still be in the queue.",
          );
        }
        scope = { projectId: own.plan, teamId: issue.teamId };
      }
      const [prepared, author] = await Promise.all([
        draftTask(userId, { ...input, blockers: refs }, scope),
        byline(context, own),
      ]);
      return {
        description: prepared.description,
        async apply() {
          const id = randomUUID();
          if (own) {
            await workerRun(context, own.id);
            await rememberWorkerTask(userId, id, own.id);
          }
          const issue = await prepared.apply(id, author);
          return {
            id: issue.id,
            task: issue.identifier,
            url: issue.url,
            approved: false,
            next: "It waits for the owner's approval before any work can start.",
          };
        },
      };
    },
  },
  contextOf,
);

const createProjectTool = definePlannedTool(
  {
    name: "tasks_create_project",
    effect: "write",
    startsOff: true,
    careful: false,
    description:
      "Create a Linear project to use as an Agent Tools plan. Add its tasks with tasks_create_task, then ask the owner to start it with tasks_ask_to_start. Needs confirm: true.",
    input: z.strictObject({
      name: text().max(200),
      team: text().max(100).describe("Linear team key or ID."),
      content: text()
        .max(MOST_TEXT - 300)
        .describe("The plan overview in Markdown."),
    }),
    privateInputs: ["content"],
    action: ({ name, team }) =>
      `create the Linear project "${name}" for team "${team}"`,
    async plan({ name, team, content }, context) {
      const caller = context.calledBy;
      if (!caller || !("agentId" in caller) || caller.onMachine) {
        throw new ToolError(
          "not_allowed",
          "Use an agent sign-in through MCP to create a project.",
        );
      }
      const author = await byline(context);
      return draftProject(context.userId, {
        name,
        team,
        overview: `${author}\n\n${content}`,
      });
    },
  },
  contextOf,
);

export const catalogTools = [
  getTaskTool,
  searchTasksTool,
  createTaskTool,
  createProjectTool,
];
