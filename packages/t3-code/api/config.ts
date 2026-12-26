import type { ApiCall, ApiConfig, ApiRoute } from "@agent-tools/internal/api";
import { reviewed } from "./groups";
import { excluded, never, secretRequest } from "./never";

const pin = "7d83e0cad934e53da313b1e4e410695d9706669d";

const askGroups = new Set([
  "worker-messages",
  "thread-answers",
  "thread-settings",
  "thread-moves",
  "schedules",
  "workflows",
]);

type Rule = readonly ["read" | "write" | "destructive", string?];
const methodOf = { read: "GET", write: "POST", destructive: "PATCH" } as const;
const entries = Object.entries(reviewed);
const groups: ApiConfig["groups"] = entries
  .filter(([, group]) =>
    Object.keys(group.calls).some((name) => !excluded(name)),
  )
  .map(([name, group]) => ({
    name: `t3-code/${name}`,
    label: group.title,
    ...(askGroups.has(name) && {
      mostIs: "ask",
      note: "Each of these calls needs your approval.",
    }),
  }));

const calls = new Map<string, { group: string; rule: Rule }>(
  entries.flatMap(([group, { calls }]) =>
    Object.entries(calls).map(
      ([name, rule]) => [name, { group, rule }] as const,
    ),
  ),
);

const modes = ["approval-required", "auto-accept-edits", "auto"] as const;
const workflowActions = ["list", "read", "questions", "cancel"] as const;
const isThreadWrite = (effect: Rule[0], field: string) =>
  effect !== "read" && field === "threadId";

export const toolName = ({ path }: ApiRoute): string =>
  path.slice("/mcp/".length);
export const checksThread = ({
  effect,
  inputs,
}: Pick<ApiCall, "effect" | "inputs">) =>
  inputs.some(({ name }) => isThreadWrite(effect, name));
export const selectableModes = modes;
export const allowedWorkflowAction = (action: unknown) =>
  workflowActions.some((allowed) => allowed === action);

export const config: ApiConfig = {
  url: `https://github.com/pingdotgg/t3code/blob/${pin}/apps/server/src/mcp/McpHttpServer.ts`,
  groups,
  group(route) {
    const name = toolName(route);
    // Left-out calls need a valid group during generation and publish no row.
    if (never(route)) return "t3-code/thread-history";
    const found = calls.get(name);
    return `t3-code/${found?.group ?? ""}`;
  },
  never,
  ours: [],
  careful(route) {
    return calls.get(toolName(route))?.rule[1];
  },
  input(route, input) {
    const name = toolName(route);
    const field = input.name;
    // Requests always operate on the connected machine.
    if (field === "environmentId") return;
    if (name === "orchestrator_capabilities" && field === "refresh") return;
    if (
      name === "t3_thread_interrupt" &&
      ["reason", "runId", "clientRequestId"].includes(field)
    )
      return;
    if (name === "t3_thread_launch") {
      if (
        [
          "delegatedFrom",
          "workflowRun",
          "generateTitle",
          "reviewPullRequest",
        ].includes(field)
      )
        return;
      if (field === "runtimeMode")
        return { ...input, required: true, choices: modes };
      if (field === "message" || field === "modelSelection")
        return { ...input, required: true };
    }
    if (name === "t3_queue" && field === "action")
      return {
        ...input,
        choices: input.choices?.filter(
          (action) => action !== "promote_to_steer",
        ),
      };
    if (name === "schedule_task")
      return field === "scheduledTaskId"
        ? { ...input, required: true }
        : undefined;
    if (name === "t3_workflow") {
      if (field === "action") return { ...input, choices: workflowActions };
      if (
        [
          "workflow",
          "input",
          "idempotencyKey",
          "wait",
          "key",
          "channel",
          "value",
          "signalId",
        ].includes(field)
      )
        return;
    }
    const effect = calls.get(name)?.rule[0];
    if (effect && isThreadWrite(effect, field))
      return { ...input, required: true };
    return input;
  },
};

const summary = (name: string) => {
  const [noun = "", ...rest] = name.replace(/^t3_/, "").split("_");
  const verb = rest.at(-1);
  return verb &&
    [
      "list",
      "read",
      "search",
      "update",
      "delete",
      "create",
      "clone",
      "wait",
    ].includes(verb)
    ? `${verb} ${[noun, ...rest.slice(0, -1)].join(" ")}`
    : [noun, ...rest].join(" ");
};

interface Declaration {
  readonly name: string;
  readonly title?: string;
  readonly description: string;
  readonly inputSchema: { readonly properties?: object };
}

export function prepareSource(source: string): string {
  const declarations = JSON.parse(source) as Declaration[];
  const paths = Object.fromEntries(
    [
      ...declarations,
      {
        name: secretRequest,
        description: "Requests a secret.",
        inputSchema: {},
      },
    ].map((entry) => {
      const rule = calls.get(entry.name)?.rule;
      if (!rule && entry.name !== secretRequest)
        throw new Error(`Review the effect and group for ${entry.name}.`);
      return [
        `/mcp/${entry.name}`,
        {
          [(rule ? methodOf[rule[0]] : "POST").toLowerCase()]: {
            operationId: entry.name,
            summary:
              entry.name === "schedule_task"
                ? "Pause a scheduled task"
                : (entry.title ?? summary(entry.name)),
            description:
              entry.name === "schedule_task"
                ? "Pause an existing scheduled task by its ID."
                : entry.name === "t3_workflow"
                  ? "List workflow runs or questions, read a run, or cancel a run."
                  : entry.description,
            ...(Object.keys(entry.inputSchema.properties ?? {}).length > 0 && {
              requestBody: {
                content: { "application/json": { schema: entry.inputSchema } },
              },
            }),
            responses: { "200": { description: "T3 Code's reply." } },
          },
        },
      ];
    }),
  );
  if (
    Object.keys(paths).length !== declarations.length + 1 ||
    calls.size !== declarations.length
  )
    throw new Error("Review the T3 Code tool names.");
  return JSON.stringify({
    openapi: "3.1.0",
    info: { version: "0.1.17" },
    paths,
  });
}
