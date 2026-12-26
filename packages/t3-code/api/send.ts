import { MachineCordoned, ToolError } from "@agent-tools/internal";
import type { ApiConnector, ApiRequest } from "@agent-tools/internal/api";
import { z } from "zod";
import { connectForApi } from "../connect";
import { readMachine } from "../operations/machine";
import generated from "./calls.json";
import { allowedWorkflowAction, config, toolName } from "./config";
import { checkWorkerInput, modeLimit, workerTarget } from "./target";

const calls = new Map(
  (generated.calls as ApiConnector["calls"]).map((call) => [call.path, call]),
);

const object = z.record(z.string(), z.unknown());

export function argumentsOf(request: ApiRequest) {
  const call = calls.get(request.path);
  if (
    !call ||
    call.method !== request.method ||
    config.never(request) ||
    request.query.size > 0 ||
    request.headers
  )
    throw new ToolError("not_allowed", "This T3 Code tool is unavailable.");
  const name = toolName(call);
  let raw: unknown;
  try {
    raw = JSON.parse(request.body ?? "{}");
  } catch {
    throw new ToolError("invalid_input", "T3 Code needs a JSON object.");
  }
  const parsed = object.safeParse(raw);
  const fields = new Set(
    call.inputs.map(({ name, wireName }) => wireName ?? name),
  );
  if (
    !parsed.success ||
    Object.keys(parsed.data).some((key) => !fields.has(key))
  )
    throw new ToolError(
      "invalid_input",
      "The tool does not take these inputs.",
    );
  const input = parsed.data;
  if (name === "t3_workflow" && !allowedWorkflowAction(input.action))
    throw new ToolError("not_allowed", "This workflow action is unavailable.");
  if (name === "schedule_task") {
    if (
      typeof input.scheduledTaskId !== "string" ||
      !input.scheduledTaskId.trim()
    )
      throw new ToolError(
        "invalid_input",
        "Choose the scheduled task to pause.",
      );
    return {
      call,
      name,
      input: { scheduledTaskId: input.scheduledTaskId, enabled: false },
    };
  }
  checkWorkerInput(call, input);
  return { call, name, input };
}

export const send: ApiConnector["send"] = async (request, context) => {
  const { call, name, input } = argumentsOf(request);
  const { client, secrets } = await connectForApi(context);
  const workers = await workerTarget(client, call, input);
  if (
    context.machineCordoned &&
    (name === "t3_thread_launch" || name === "t3_thread_send") &&
    (await context.machineCordoned(await readMachine(client)))
  )
    throw new MachineCordoned();
  const output = await client.apiCall(
    name,
    input,
    call.effect === "read",
    modeLimit(workers),
  );
  return {
    response: Response.json(
      typeof output === "string" ? { text: output } : output,
    ),
    secrets,
  };
};
