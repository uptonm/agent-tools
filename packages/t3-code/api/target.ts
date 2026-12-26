import { ToolError } from "@agent-tools/internal";
import type { ApiCall } from "@agent-tools/internal/api";
import { z } from "zod";
import type { T3CodeClient } from "../client";
import { isWorkerProvider } from "../operations/models";
import { checkText } from "../operations/start";
import { checksThread, selectableModes, toolName } from "./config";

const name = z
  .string()
  .min(1)
  .refine((value) => value.trim() === value);
const mode = z.enum(selectableModes);
const interaction = z.enum(["default", "plan"]);
const model = z.strictObject({
  instanceId: name.refine(isWorkerProvider),
  model: name,
});
const threadInfo = z.object({
  thread: z.object({
    threadId: name,
    title: z.string(),
    projectId: name,
    providerInstanceId: name,
    model: name,
    runtimeMode: mode,
    interactionMode: interaction,
  }),
});

const newWorker = z.object({
  projectId: name.optional(),
  scratch: z.boolean().optional(),
  modelSelection: model,
  runtimeMode: mode,
  interactionMode: interaction.default("default"),
  message: z.string(),
});

type Input = Readonly<Record<string, unknown>>;
export interface Worker {
  readonly project?: string;
  readonly thread?: { readonly id: string; readonly title: string };
  readonly provider: string;
  readonly model: string;
  readonly mode: z.output<typeof mode>;
  readonly interaction: z.output<typeof interaction>;
}

function refused(): never {
  throw new ToolError(
    "invalid_input",
    "Choose the worker, model and access explicitly. Use a provider entry whose ID ends in -workers.",
  );
}

export function checkWorkerInput(call: ApiCall, input: Input): void {
  const tool = toolName(call);
  if (tool === "t3_thread_launch") {
    const parsed = newWorker.safeParse(input);
    if (
      !parsed.success ||
      Boolean(parsed.data.projectId) === (parsed.data.scratch === true)
    )
      refused();
  }
  if (checksThread(call) && !name.safeParse(input.threadId).success) refused();
  if (
    tool === "t3_thread_transfer" &&
    (input.action === "merge_back"
      ? !name.safeParse(input.targetThreadId).success
      : input.targetThreadId !== undefined)
  )
    refused();
  if (
    tool === "t3_thread_configure" &&
    input.modelSelection !== undefined &&
    !model.safeParse(input.modelSelection).success
  )
    refused();
  if (tool === "t3_queue" && input.action === "promote_to_steer") refused();
  for (const text of [input.message, input.text]) {
    if (typeof text === "string") checkText(text);
  }
}

async function readWorker(
  client: T3CodeClient,
  threadId: unknown,
): Promise<Worker> {
  const target = await client.look(
    "t3_thread_read",
    { threadId, limit: 1, runLimit: 1, maxCharsPerItem: 1 },
    z.unknown(),
  );
  const parsed = threadInfo.safeParse(target);
  if (
    !parsed.success ||
    parsed.data.thread.threadId !== threadId ||
    !isWorkerProvider(parsed.data.thread.providerInstanceId)
  )
    throw new ToolError(
      "not_allowed",
      "This thread must use a worker provider entry and a mode below Full access.",
    );
  const { thread } = parsed.data;
  return {
    project: thread.projectId,
    thread: { id: thread.threadId, title: thread.title },
    provider: thread.providerInstanceId,
    model: thread.model,
    mode: thread.runtimeMode,
    interaction: thread.interactionMode,
  };
}

/** Recheck every destination when describing the approval and when it runs. */
export async function workerTarget(
  client: T3CodeClient,
  call: ApiCall,
  input: Input,
): Promise<readonly Worker[]> {
  const tool = toolName(call);
  if (tool === "t3_thread_launch") {
    const launch = newWorker.parse(input);
    return [
      {
        project: launch.projectId,
        provider: launch.modelSelection.instanceId,
        model: launch.modelSelection.model,
        mode: launch.runtimeMode,
        interaction: launch.interactionMode,
      },
    ];
  }
  if (!checksThread(call)) return [];
  const ids =
    tool === "t3_thread_transfer" && input.action === "merge_back"
      ? [input.threadId, input.targetThreadId]
      : [input.threadId];
  return Promise.all(ids.map((id) => readWorker(client, id)));
}

/** T3 Code takes one ceiling for the whole call, including transfers. */
export function modeLimit(workers: readonly Worker[]): string | undefined {
  if (workers.length === 0) return;
  const runtime =
    selectableModes.findLast((mode) =>
      workers.some((worker) => worker.mode === mode),
    ) ?? selectableModes[0];
  const interaction = workers.some((worker) => worker.interaction === "default")
    ? "default"
    : "plan";
  return `${runtime}/${interaction}`;
}
