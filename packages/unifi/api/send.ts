import {
  readFields,
  sendHomeApiRequest,
  ToolError,
} from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { fields } from "../connect";

export const send: ApiConnector["send"] = async (request, context) => {
  if (!request.path.startsWith("/") || request.path.startsWith("//")) {
    throw new ToolError("invalid_input", "Invalid UniFi API path.");
  }
  const saved = await readFields("unifi", fields, context);
  const reply = await sendHomeApiRequest(context.userId, "unifi", {
    method: request.method,
    path: request.path,
    query: request.query.toString(),
    ...(request.body !== undefined && { body: request.body }),
    ...(request.media && { media: request.media }),
    ...(request.headers && { headers: request.headers }),
    effect:
      request.method === "GET" || request.method === "HEAD" ? "read" : "write",
  });
  const bytes = Buffer.from(reply.body, "base64");
  return {
    response: new Response(bytes, {
      status: reply.status,
      headers: reply.contentType ? { "content-type": reply.contentType } : {},
    }),
    secrets: [saved.apiKey],
  };
};
