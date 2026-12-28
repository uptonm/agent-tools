import {
  definePlannedTool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { applyTaskEdit } from "../db/queue";
import { byline, workerRun } from "./catalog-tools";
import { draftEdit } from "./linear";
import { isResearch, MOST_TEXT, stamp } from "./text";
import {
  LINK_BLOCKER,
  MOVE_TASK,
  UNLINK_BLOCKER,
  UPDATE_PROJECT,
  UPDATE_TASK,
} from "./tool-names";

const ref = z.string().trim().min(1).max(200);
const task = ref.describe("Exact Linear task number or ID.");
const project = ref.describe("Exact Linear project name or ID.");
const contextOf = async (context: ToolContext) => context;
const change = { effect: "destructive", startsOff: true } as const;

// Neither a confirmation preview nor Activity should disclose unapproved text.
function summary(fields: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) =>
      ["title", "body", "content"].includes(key) && typeof value === "string"
        ? [key, { characters: value.length, version: stamp(value) }]
        : [key, value],
    ),
  );
}

async function plan(
  context: ToolContext,
  edit: Parameters<typeof draftEdit>[1],
  run?: string,
) {
  const { userId, execution } = context;
  const worker = await workerRun(context, run);
  if (worker) {
    if (
      worker.reads ||
      isResearch(worker.version) ||
      !("task" in edit) ||
      ![worker.task, worker.issueId].includes(edit.task) ||
      Object.keys(edit).some(
        (key) =>
          key !== "task" &&
          key !== "priority" &&
          edit[key as keyof typeof edit] !== undefined,
      )
    )
      throw new ToolError(
        "not_allowed",
        "A builder can only change its own task's priority. Use tasks_raise_labels to raise its classification.",
      );
    edit = { ...edit, task: worker.issueId };
  }
  const attribution = (await byline(context, worker)).replace(
    /^Created/,
    "Edited",
  );
  if ("content" in edit)
    edit = { ...edit, content: `${attribution}\n\n${edit.content}` };
  else if ("body" in edit && edit.body !== undefined)
    edit = { ...edit, body: `${attribution}\n\n${edit.body}` };
  const prepared = await draftEdit(userId, edit);
  const { id, withdraw } = prepared;
  const audit = {
    target: id,
    attribution,
    before: summary(prepared.before),
    after: summary(prepared.after),
  };
  const approval = withdraw
    ? "Withdraw task approval before writing. The updated task needs a fresh approval."
    : "This keeps any existing task approval.";
  return {
    description: [
      attribution,
      id,
      JSON.stringify(audit.before),
      JSON.stringify(audit.after),
      approval,
    ].join("\n"),
    async apply() {
      if (!execution)
        throw new ToolError(
          "not_allowed",
          "Use an authenticated tool call with Activity.",
        );
      if (worker) await workerRun(context, worker.id);
      await applyTaskEdit(
        userId,
        execution.activityId,
        audit,
        withdraw ? id : undefined,
        prepared.apply,
      );
      return { id, updated: true, approval };
    },
  };
}

const update = definePlannedTool(
  {
    ...change,
    name: UPDATE_TASK,
    careful: "Changes approved work",
    description:
      "Edit a task in Linear. Changed title, body or labels require fresh task approval. State and priority keep approval. Builders may change only their own priority. Needs confirm: true.",
    input: z.strictObject({
      task,
      run: z
        .uuid()
        .optional()
        .describe("Your active builder run, required for CLI agents."),
      title: ref.optional(),
      body: z
        .string()
        .max(MOST_TEXT - 300)
        .optional()
        .describe("Replacement description in Markdown."),
      labels: z
        .string()
        .max(3000)
        .optional()
        .describe(
          "Complete comma-separated label names or IDs. Only the owner can remove Sensitive.",
        ),
      priority: z.enum(["none", "urgent", "high", "medium", "low"]).optional(),
      state: ref.optional().describe("Exact team state name or ID."),
    }),
    privateInputs: ["body", "title"],
    action: ({ task }) => `update task ${task} in Linear`,
    plan: ({ run, ...edit }, context) => plan(context, edit, run),
  },
  contextOf,
);

const move = definePlannedTool(
  {
    ...change,
    name: MOVE_TASK,
    careful: "Changes approved work",
    description:
      "Move a Linear task to another project. Requires fresh task approval. Needs confirm: true.",
    input: z.strictObject({ task, project }),
    action: ({ task, project }) => `move ${task} to ${project} in Linear`,
    plan: (input, context) => plan(context, input),
  },
  contextOf,
);

const blocker = (link: boolean) =>
  definePlannedTool(
    {
      ...change,
      name: link ? LINK_BLOCKER : UNLINK_BLOCKER,
      careful: link ? "Blocks a task" : "Removes a blocker",
      description: link
        ? "Make a task wait for another task in Linear. Needs confirm: true."
        : "Remove only this directed blocker from a task in Linear. Needs confirm: true.",
      input: z.strictObject({
        task,
        blocker: ref.describe(
          "Number or ID of the task that must finish first.",
        ),
      }),
      action: ({ task, blocker }) =>
        link
          ? `make ${task} wait for ${blocker}`
          : `remove ${blocker} as a blocker of ${task}`,
      plan: (input, context) => plan(context, { ...input, link }),
    },
    contextOf,
  );

const updateProject = definePlannedTool(
  {
    ...change,
    name: UPDATE_PROJECT,
    careful: "Replaces plan content",
    description:
      "Replace a Linear plan's Markdown overview. Leaves its repo and task approvals unchanged. Needs confirm: true.",
    input: z.strictObject({
      project,
      content: z
        .string()
        .min(1)
        .max(MOST_TEXT - 300),
    }),
    privateInputs: ["content"],
    action: ({ project }) => `replace the overview of ${project} in Linear`,
    plan: (input, context) => plan(context, input),
  },
  contextOf,
);

export const editTools = [
  update,
  move,
  blocker(true),
  blocker(false),
  updateProject,
];
