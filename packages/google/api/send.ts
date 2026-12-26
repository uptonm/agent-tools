import { readFields, ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";

const connectionFields = {
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: true,
    help: "Press Connect.",
  },
} as const;

function hostOf(path: string): string {
  if (path.startsWith("/gmail/")) return "https://gmail.googleapis.com";
  if (path.startsWith("/calendar/")) return "https://www.googleapis.com";
  if (path.startsWith("/drive/")) return "https://www.googleapis.com";
  if (path.startsWith("/v1/documents")) return "https://docs.googleapis.com";
  if (path.startsWith("/v4/spreadsheets"))
    return "https://sheets.googleapis.com";
  throw new ToolError("invalid_input", "Invalid Google API path.");
}

export const send: ApiConnector["send"] = async (request, context) => {
  if (!request.path.startsWith("/") || request.path.startsWith("//")) {
    throw new ToolError("invalid_input", "Invalid Google API path.");
  }
  const { accessToken } = await readFields("google", connectionFields, context);
  const address = new URL(`${hostOf(request.path)}${request.path}`);
  address.search = request.query.toString();
  const response = await fetch(address, {
    method: request.method,
    headers: {
      ...request.headers,
      authorization: `Bearer ${accessToken}`,
      ...(request.media &&
        request.body !== undefined && { "content-type": request.media }),
    },
    ...(request.body !== undefined && { body: request.body }),
    redirect: "manual",
    signal: AbortSignal.timeout(
      request.method === "GET" || request.method === "HEAD" ? 15_000 : 30_000,
    ),
  });
  return { response, secrets: [accessToken] };
};
