import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { catalogTools } from "./catalog-tools";
import { commentTools } from "./comments";
import { controlTools } from "./controls";
import { editTools } from "./edits";

import { plansForAgents } from "./overview";
import { pauseTask } from "./pause-task";
import { addTask, askToStart, raiseLabels, report } from "./report";
import { MOST_TEXT } from "./text";
import { ADD_TASK_TOOL, RAISE_LABELS_TOOL, REPORT_TOOL } from "./tool-names";

export { isTaskCatalogRead, taskCatalogAnswer } from "./catalog-tools";
export { dispatchAnswer, queueTools } from "./controls";
export { dispatchTools } from "./dispatch-tools";

const text = () => z.string().trim().min(1);

const run = z
  .uuid()
  .describe(
    "Your run, as the queue wrote it into the text that you started with.",
  );

const listTasksTool = defineTool({
  name: "tasks_list_tasks",
  description:
    "List the plans that the owner picked for the queue, each with its open tasks in the order in which the queue starts them, and where each stands. They're issues of projects in the owner's Linear. A task has its title and link here once the owner said yes to its text. The queue gives the work out itself: nobody takes a task.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, { userId }) => plansForAgents(userId),
});

const askToStartTool = defineTool({
  name: "tasks_ask_to_start",
  title: "Ask to start a plan",
  description:
    "Ask the owner to start a plan: a project in their Linear. They see every task with its text and labels and say yes once for all of them. For a project that isn't in their queue yet, name its repo too: their one yes puts it in the queue with that repo. Asking again while that waits changes nothing. Create the project with tasks_create_project and its issues with tasks_create_task, with one Difficulty label and Sensitive where needed. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    plan: text().describe(
      "The project's exact name, or its ID from Linear or from tasks_list_tasks.",
    ),
    repo: text()
      .max(200)
      .optional()
      .describe(
        "Only for a project that isn't in the queue yet: its repo as owner/name, one that the owner switched on for Agent Tools. Its workers open and merge pull requests there.",
      ),
    reason: text()
      .max(2000)
      .optional()
      .describe("Why the plan needs a decision now."),
    risk: text()
      .max(2000)
      .optional()
      .describe("Plan-specific risks and what can be undone."),
    recommendation: text()
      .max(2000)
      .optional()
      .describe("What you recommend and why."),
    evidence: text()
      .max(4000)
      .optional()
      .describe("Evidence and links the owner can check."),
  }),
  privateInputs: ["reason", "risk", "recommendation", "evidence"],
  action: ({ plan, repo }) =>
    repo === undefined
      ? `ask the owner to start the plan "${plan}"`
      : `ask the owner to start the plan "${plan}" in the repo ${repo}`,
  async run({ plan, repo, ...brief }, { userId, calledBy }) {
    await askToStart(userId, calledBy, plan, repo, brief);
    return "The owner was asked. Nothing starts before their yes.";
  },
});

const pauseTaskTool = defineTool({
  name: "tasks_pause_task",
  startsOff: true,
  title: "Pause a task for the owner",
  effect: "destructive",
  careful: "Pauses a task",
  description:
    "Pause one approved task before a worker takes it. Only the owner can release it in Approvals. Repeating a pause keeps the original reason. Needs confirm: true.",
  input: z.strictObject({
    task: text().describe(
      "Exact task number from tasks_list_tasks, such as ENG-12.",
    ),
    reason: text()
      .max(2000)
      .describe("What the owner should check before work starts."),
  }),
  privateInputs: ["reason"],
  action: ({ task }) =>
    `pause ${task} until the owner releases it in Approvals`,
  run: ({ task, reason }, { userId, calledBy }) =>
    pauseTask(userId, calledBy, task, reason),
});

const reportTool = defineTool({
  name: REPORT_TOOL,
  title: "Report on your run",
  description:
    "Only for a worker that the queue started, with the CLI on the machine where it runs. Say that your task is done, that it can't be done, ask the owner a question, say that you wait for their yes to a call of yours, or save a requested checkpoint before the machine drains. Report a green pull request as done before merging to check whether you or the owner merges it. Merge your own pull request when the required checks are green and the answer says it is yours to merge. Report it again after merging. The queue notes the verified commit on the issue. After saving a checkpoint, end the turn. After a question or approval wait, stop: the answer is written to you where you run. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    run,
    is: z.enum(["done", "failed", "question", "waiting", "checkpoint"]),
    branch: z
      .string()
      .max(200)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/)
      .optional()
      .describe("The branch pushed to GitHub for a requested checkpoint."),
    commit: z
      .string()
      .regex(/^[0-9a-f]{40}$/)
      .optional()
      .describe("The full pushed commit ID for a requested checkpoint."),
    words: text()
      .max(4000)
      .optional()
      .describe(
        "What you did, why it can't be done, or what you ask. Not with waiting.",
      ),
    pullRequest: z
      .url()
      .optional()
      .describe("The pull request's address, in the plan's repo."),
    request: z
      .uuid()
      .optional()
      .describe(
        "Only with waiting: the request's ID, from the answer of the call that the owner has to approve.",
      ),
  }),
  privateInputs: ["words"],
  action: ({ is }) =>
    is === "question"
      ? "ask the owner a question"
      : is === "waiting"
        ? "say that a run waits for the owner's yes"
        : is === "checkpoint"
          ? "save a checkpoint and note its verified commit on the issue"
          : `report a run as ${is}`,
  run: (input, context) => report(context, input),
});

const addTaskTool = defineTool({
  name: ADD_TASK_TOOL,
  title: "Add a task to your plan",
  description:
    "Only for a worker that the queue started, with the CLI on the machine where it runs. Add a task to the plan of your own run, for work that you found and that isn't yours to do now. It waits for the owner to approve its text before it can start. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    run,
    title: text().max(200).describe("What is to do, in a few words."),
    description: text()
      .max(MOST_TEXT)
      .describe(
        "All that its worker has to know, in Markdown: what to do, and how anybody can tell that it's done.",
      ),
  }),
  privateInputs: ["description"],
  action: ({ title }) => `add the task "${title}"`,
  run: (input, context) => addTask(context, input),
});

const raiseLabelsTool = defineTool({
  name: RAISE_LABELS_TOOL,
  title: "Raise the labels of your task",
  description:
    "Only for a worker that the queue started, with the CLI on the machine where it runs. Raise the difficulty or add Sensitive to your own task. Keep working unless the answer says to stop for a new builder. These raises count for reviews and retries. Needs confirm: true.",
  effect: "write",
  careful: false,
  startsOff: true,
  input: z.strictObject({
    run,
    difficulty: z
      .enum(["Standard", "Hard"])
      .optional()
      .describe("The minimum difficulty."),
    sensitive: z.boolean().optional().describe("Raise the risk to Sensitive."),
  }),
  action: () => "raise the labels of a task",
  run: (input, context) => raiseLabels(context, input),
});

export const taskTools: readonly Tool[] = [
  listTasksTool,
  askToStartTool,
  pauseTaskTool,
  reportTool,
  addTaskTool,
  raiseLabelsTool,
  ...commentTools,
  ...controlTools,
  ...catalogTools,
  ...editTools,
];
