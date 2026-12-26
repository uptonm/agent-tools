import { readFields, ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";

const API = "https://api.cloudflare.com/client/v4";

const fields = {
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: true,
    help: "Press Connect.",
  },
} as const;

export const send: ApiConnector["send"] = async (request, context) => {
  if (!request.path.startsWith("/") || request.path.startsWith("//")) {
    throw new ToolError("invalid_input", "Invalid Cloudflare API path.");
  }
  const { accessToken } = await readFields("cloudflare", fields, context);
  const address = new URL(`${API}${request.path}`);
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
