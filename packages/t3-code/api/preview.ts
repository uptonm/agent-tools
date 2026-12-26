import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { T3CodeClient } from "../client";
import { readMachine } from "../operations/machine";
import { readModels } from "../operations/models";
import type { Worker } from "./target";

type Input = Readonly<Record<string, unknown>>;

const name = z.string().trim().min(1);
const projectInfo = z.object({ id: name, title: name });
const selection = z.object({ instanceId: name, model: name });
const scheduleInfo = z.object({
  tasks: z.array(z.object({ scheduledTaskId: name, title: name })),
});
const workflowInfo = z.object({
  run: z.object({ runId: name, title: name }),
});
const activity = z.object({
  thread: z.object({ threadId: name }),
  items: z.array(
    z.object({
      sourceThreadId: name,
      visibility: z.string(),
      type: z.string(),
      subagentId: name.optional(),
      title: z.string().nullable(),
    }),
  ),
  earlierPosition: z.number().int().nonnegative().nullish(),
});
const pendingQuestion = z.object({
  requestId: name,
  questions: z
    .array(
      z.object({
        id: z.string(),
        header: z.string(),
        question: z.string(),
        options: z.array(
          z.object({
            label: z.string(),
            description: z.string(),
            value: z.string().optional(),
            preview: z.string().optional(),
          }),
        ),
        multiSelect: z.boolean().optional(),
        minSelections: z.number().int().optional(),
        allowCustomAnswer: z.boolean().optional(),
        initialAnswer: z.string().optional(),
        required: z.boolean().optional(),
      }),
    )
    .min(1),
});
const answers = z.record(z.string(), z.unknown());

function missing(what: string): never {
  throw new ToolError(
    "not_allowed",
    `The ${what} could not be verified for approval.`,
  );
}

const onOneLine = (value: string) => JSON.stringify(value).slice(1, -1);
const named = (title: string, id: string) =>
  title === id ? onOneLine(id) : `${onOneLine(title)} (${onOneLine(id)})`;

async function modelTitle(
  client: T3CodeClient,
  provider: string,
  model: string,
) {
  const { models } = await readModels(client, model);
  const found = models.find(
    (entry) => entry.provider === provider && entry.model === model,
  );
  if (!found?.name.trim()) missing("model");
  return `${named(found.name, model)} · ${onOneLine(provider)}`;
}

async function workerDetails(client: T3CodeClient, worker: Worker) {
  const projectName = async (id: string) => {
    const project = await client.look(
      "t3_project_read",
      { projectId: id },
      projectInfo,
    );
    if (project.id !== id) missing("project");
    return named(project.title, id);
  };
  const [project, model] = await Promise.all([
    worker.project ? projectName(worker.project) : "Scratch",
    modelTitle(client, worker.provider, worker.model),
  ]);
  if (worker.thread && !worker.thread.title.trim()) missing("thread title");
  return [
    ...(worker.thread
      ? [`Thread: ${named(worker.thread.title, worker.thread.id)}`]
      : []),
    `Project: ${project}`,
    `Model: ${model}`,
    `Mode: ${worker.mode} / ${worker.interaction}`,
  ].join("\n");
}

async function answerDetails(client: T3CodeClient, input: Input) {
  const { threadId, requestId } = input;
  const parsed = answers.safeParse(input.answers);
  if (!name.safeParse(requestId).success || !parsed.success)
    missing("question and answer");
  const question = await client.lookAction(
    {
      tool: "t3_pending_request",
      input: { action: "read", threadId, requestId },
    },
    pendingQuestion,
  );
  if (question.requestId !== requestId) missing("question");
  return [
    `Worker question (${onOneLine(question.requestId)})`,
    JSON.stringify(question.questions, null, 2),
    "Proposed answer",
    JSON.stringify(parsed.data, null, 2),
  ].join("\n");
}

async function scheduleTitle(client: T3CodeClient, id: unknown) {
  if (!name.safeParse(id).success) missing("scheduled task");
  const { tasks } = await client.look(
    "list_scheduled_tasks",
    { scheduledTaskId: id },
    scheduleInfo,
  );
  const task = tasks.find(({ scheduledTaskId }) => scheduledTaskId === id);
  if (!task) missing("scheduled task");
  return `Scheduled task: ${named(task.title, task.scheduledTaskId)}`;
}

async function workflowTitle(client: T3CodeClient, id: unknown) {
  if (!name.safeParse(id).success) missing("workflow");
  const { run } = await client.lookAction(
    {
      tool: "t3_workflow",
      input: { action: "read", runId: id },
    },
    workflowInfo,
  );
  if (run.runId !== id) missing("workflow");
  return `Workflow: ${named(run.title, run.runId)}`;
}

async function nativeWorkflowTitle(client: T3CodeClient, input: Input) {
  const { threadId, subagentId } = input;
  if (!name.safeParse(subagentId).success) missing("workflow");
  let beforePosition: number | undefined;
  // The native workflow has a subagent ID in its thread's activity.
  for (let page = 0; page < 5; page++) {
    const result = await client.look(
      "t3_thread_read",
      {
        threadId,
        view: "activity",
        limit: 100,
        runLimit: 1,
        maxCharsPerItem: 1,
        beforePosition,
      },
      activity,
    );
    if (result.thread.threadId !== threadId) break;
    const item = result.items.find(
      (item) =>
        item.visibility === "local" &&
        item.sourceThreadId === threadId &&
        item.type === "subagent" &&
        item.subagentId === subagentId,
    );
    if (item?.title?.trim() && item.subagentId)
      return `Workflow: ${named(item.title, item.subagentId)}`;
    if (
      result.earlierPosition == null ||
      (beforePosition !== undefined && result.earlierPosition >= beforePosition)
    )
      break;
    beforePosition = result.earlierPosition;
  }
  missing("workflow");
}

export const describesWork = (tool: string) =>
  tool === "schedule_task" ||
  tool === "delete_scheduled_task" ||
  tool === "t3_workflow" ||
  tool === "t3_workflow_stop";

async function moreDetails(client: T3CodeClient, tool: string, input: Input) {
  if (tool === "t3_pending_request" && input.action === "respond")
    return answerDetails(client, input);
  if (tool === "t3_thread_configure" && input.modelSelection !== undefined) {
    const model = selection.parse(input.modelSelection);
    return `New model: ${await modelTitle(client, model.instanceId, model.model)}`;
  }
  if (tool === "schedule_task" || tool === "delete_scheduled_task")
    return scheduleTitle(client, input.scheduledTaskId);
  if (tool === "t3_workflow" && input.action === "cancel")
    return workflowTitle(client, input.runId);
  if (tool === "t3_workflow_stop") return nativeWorkflowTitle(client, input);
}

export async function approvalPreview(
  client: T3CodeClient,
  tool: string,
  input: Input,
  workers: readonly Worker[],
) {
  const machine = await readMachine(client);
  const details = await Promise.all(
    workers.map((worker) => workerDetails(client, worker)),
  );
  const extra = await moreDetails(client, tool, input);
  const threadDetails =
    details.length === 2
      ? [`Source\n${details[0]}`, `Target\n${details[1]}`]
      : details;
  return [
    `Machine: ${named(machine.name, machine.id)}`,
    ...threadDetails,
    extra,
  ]
    .filter(Boolean)
    .join("\n\n");
}
