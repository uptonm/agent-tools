import { readFields, ToolError } from "@agent-tools/internal";
import type { ApiConnector, ApiRequest } from "@agent-tools/internal/api";
import catalog from "./select.json";

const API = "https://api.linear.app/graphql";

const keyFields = {
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: false,
    help: "Press Connect.",
  },
  apiKey: {
    label: "API key",
    kind: "secret",
    required: false,
    help: "Press Connect instead.",
  },
} as const;

const selections = catalog.selections as Record<string, string>;
const argTypes = catalog.args as Record<string, Record<string, string>>;

function variablesOf(request: ApiRequest): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [name, value] of request.query) values[name] = value;
  if (request.body) {
    const body = JSON.parse(request.body) as Record<string, unknown>;
    Object.assign(values, body);
  }
  return values;
}

function documentOf(request: ApiRequest, values: Record<string, unknown>) {
  const [, kind, field] = request.path.split("/");
  if ((kind !== "query" && kind !== "mutation") || !field) {
    throw new ToolError("invalid_input", "Invalid Linear API path.");
  }
  const key = `${kind}/${field}`;
  const selection = selections[key] ?? "";
  const types = argTypes[key] ?? {};
  const names = Object.keys(values);
  const defs = names
    .map((name) => `$${name}: ${types[name] ?? "String"}`)
    .join(", ");
  const args = names.map((name) => `${name}: $${name}`).join(", ");
  const header = names.length ? `${kind} Api(${defs})` : `${kind} Api`;
  const call = args ? `${field}(${args})` : field;
  return `${header} { ${call} ${selection} }`;
}

export const send: ApiConnector["send"] = async (request, context) => {
  if (!request.path.startsWith("/") || request.path.startsWith("//")) {
    throw new ToolError("invalid_input", "Invalid Linear API path.");
  }
  const { accessToken, apiKey } = await readFields(
    "linear",
    keyFields,
    context,
  );
  const authorization = accessToken ? `Bearer ${accessToken}` : apiKey;
  if (!authorization) {
    throw new ToolError(
      "missing_key",
      "Linear isn't connected. Connect it on the Connectors page.",
    );
  }
  const values = variablesOf(request);
  const response = await fetch(API, {
    method: "POST",
    headers: {
      authorization,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      query: documentOf(request, values),
      variables: values,
    }),
    redirect: "manual",
    signal: AbortSignal.timeout(request.method === "GET" ? 15_000 : 30_000),
  });
  return {
    response,
    secrets: [authorization, accessToken, apiKey].filter(
      (value): value is string => Boolean(value),
    ),
  };
};
