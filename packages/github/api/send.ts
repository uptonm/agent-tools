import { readFields, ToolError } from "@agent-tools/internal";
import type { ApiCall, ApiConnector } from "@agent-tools/internal/api";
import { createAppClient } from "../client";
import { appFields, fields } from "../connect";
import saved from "./calls.json";
import rights from "./rights.json";

const connectionFields = {
  installationId: {
    label: "installation",
    kind: "setting",
    required: true,
    help: "Press Connect.",
  },
} as const;

const calls = saved.calls as readonly Pick<
  ApiCall,
  "method" | "path" | "effect"
>[];
const table = rights as Record<
  string,
  {
    any: boolean;
    needs: readonly { permission: string; access: string }[];
  }
>;

const templateOf = (method: string, path: string) => {
  const parts = path.split("/");
  return calls.find((call) => {
    if (call.method !== method) return false;
    const template = call.path.split("/");
    return (
      template.length === parts.length &&
      template.every((part, index) => {
        const filled = parts[index] ?? "";
        const verb = part.match(/^\{[a-zA-Z0-9_.-]+\}(:[A-Za-z0-9._-]+)$/)?.[1];
        return (
          (part.startsWith("{") && (!verb || filled.endsWith(verb))) ||
          part === filled
        );
      })
    );
  });
};

const repoOf = (path: string) => {
  const match = path.match(/^\/repos\/([^/]+)\/([^/]+)(?:\/|$)/);
  return match?.[2];
};

/** Only this call's right, from the list behind GitHub's docs, through createToken. */
export function limitsOf(method: string, path: string) {
  const call = templateOf(method, path);
  const listed = call ? table[`${call.method} ${call.path}`] : undefined;
  const read = call?.effect === "read" || !call;
  const chosen = listed
    ? listed.any
      ? listed.needs.slice(0, 1)
      : listed.needs
    : [{ permission: "metadata", access: "read" }];
  const permissions = Object.fromEntries(
    chosen.map(({ permission, access }) => [
      permission,
      read ? "read" : access,
    ]),
  );
  const repo = repoOf(path);
  return {
    permissions,
    ...(repo && { repositories: [repo] }),
  };
}

export const send: ApiConnector["send"] = async (request, context) => {
  if (!request.path.startsWith("/") || request.path.startsWith("//")) {
    throw new ToolError("invalid_input", "Invalid GitHub API path.");
  }
  const { installationId, ...credential } = await readFields(
    "github",
    { ...fields, ...appFields, ...connectionFields },
    context,
  );
  const limits = limitsOf(request.method, request.path);
  const { token } = await createAppClient(credential).createToken(
    installationId,
    limits,
  );
  const address = new URL(request.path, "https://api.github.com");
  address.search = request.query.toString();
  const response = await fetch(address, {
    method: request.method,
    headers: {
      ...request.headers,
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "user-agent": "agent-tools",
      "x-github-api-version": "2022-11-28",
      ...(request.media &&
        request.body !== undefined && { "content-type": request.media }),
    },
    ...(request.body !== undefined && { body: request.body }),
    redirect: "manual",
    signal: AbortSignal.timeout(
      request.method === "GET" || request.method === "HEAD" ? 15_000 : 30_000,
    ),
  });
  return { response, secrets: [token, credential.privateKey] };
};
