import {
  defineTool,
  type Tool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import type { ApiCall, ApiConnector } from "@agent-tools/internal/api";
import { hideApiAnswer, hideApiText, type Redactions } from "./answer";
import { structuredInput, withBodySecretLengths } from "./body-secrets";
import { schemaOf } from "./input";
import { requestOf } from "./request";
import { missingScopes, redactionsFor, runApi } from "./run";

/** For what counts as a Write. Some services change something with a GET, and the owner must not read "Read" there. */
const LABELS = {
  GET: "Run",
  HEAD: "Run",
  PUT: "Change",
  PATCH: "Change",
  DELETE: "Delete",
  POST: "Send",
};

export function apiTool(api: ApiConnector, label: string, call: ApiCall): Tool {
  const group = api.config.groups.find(({ name }) => name === call.group);
  if (!group) throw new Error(`No group for ${call.name}.`);
  const groupLabel = group.label;
  const action = () =>
    `${call.effect === "read" ? "Read" : LABELS[call.method]} · ${label} · ${groupLabel}`;
  const input = schemaOf(call.inputs);
  const secretInputs = call.inputs
    .filter(({ secret }) => secret)
    .map(({ name }) => name);
  const def = {
    name: call.name as Parameters<typeof defineTool>[0]["name"],
    title: call.title,
    description: `From ${label}'s API description: ${call.description || call.title}`,
    input,
    secretInputs,
    privateInputs: call.inputs
      .filter(({ at }) => at === "body")
      .map(({ name }) => name),
    run: (values: Record<string, unknown>, context: ToolContext) =>
      runApi(api, call, values, context),
  };
  const tool = defineTool(
    call.effect === "read"
      ? { ...def, effect: "read" }
      : { ...def, effect: call.effect, careful: call.careful, action },
  );

  function requestText(raw: unknown) {
    tool.check(raw);
    const values = tool.clean(raw);
    const { path, query, body, media } = requestOf(api, call, values);
    const redactions = redactionsFor(api, call, values);
    const params = query.toString();
    const address = hideApiText(
      `${call.method} ${path}${params ? `?${params}` : ""}`,
      redactions,
    );
    if (!body) return address;
    const parsed = structuredInput(body);
    const shown =
      parsed !== undefined && (media === "application/json" || !media)
        ? maskedBody(parsed, redactions)
        : hideApiText(body, redactions);
    return `${address}\n${shown}`;
  }

  function maskedBody(value: unknown, redactions: Redactions) {
    return JSON.stringify(
      withBodySecretLengths(api.config, call, value, (inner) =>
        hideApiAnswer(inner, redactions),
      ),
    );
  }

  return {
    ...tool,
    inputForApproval(name, value) {
      const field = call.inputs.find((input) => input.name === name);
      if (
        field?.at !== "body" ||
        (field.type !== "object" && field.type !== "array")
      )
        return value;
      const parsed = structuredInput(value);
      if (parsed === undefined) return "[hidden, invalid JSON]";
      try {
        const redactions = redactionsFor(api, call, { [name]: value });
        return maskedBody(parsed, redactions);
      } catch {
        return `[hidden, ${String(value).length} characters]`;
      }
    },
    fromApi: {
      group: call.group,
      since: call.since,
      ...(group.mostIs && { mostIs: group.mostIs }),
    },
    secretInputs,
    apiDetails: {
      inputs: call.inputs,
      missing: missingScopes(call, api),
      hasCurrent: Boolean(call.before),
      groupLabel,
      requestOf: requestText,
    },
    hasPreview: Boolean(call.before),
    // A refusal for missing confirmation must never send a request, even to preview it.
    async describe(raw: unknown, context: ToolContext) {
      tool.check(raw);
      if (!call.before) return { action: action(), preview: undefined };
      const values = tool.clean(raw);
      const current: ApiCall = {
        ...call,
        ...call.before,
        effect: "read",
        method: "GET",
        headers: call.before.headers,
      };
      const pathOnly = Object.fromEntries(
        current.inputs
          .filter(({ at }) => at === "path")
          .map(({ name }) => [name, values[name]]),
      );
      const parsed = schemaOf(current.inputs).safeParse(pathOnly);
      if (!parsed.success)
        return {
          action: action(),
          preview: "The API needs other inputs to show what is there now.",
        };
      try {
        const before = await runApi(api, current, parsed.data, context);
        const names = new Set(
          call.inputs
            .filter(({ at }) => at === "body")
            .map(({ name, wireName }) => wireName ?? name),
        );
        const shown =
          call.method === "PATCH" && before && typeof before === "object"
            ? Object.fromEntries(
                Object.entries(before).filter(([name]) => names.has(name)),
              )
            : before;
        return {
          action: action(),
          preview:
            typeof shown === "string" ? shown : JSON.stringify(shown, null, 2),
        };
      } catch (error) {
        if (!(error instanceof ToolError)) throw error;
        return { action: action(), preview: error.message };
      }
    },
  };
}
