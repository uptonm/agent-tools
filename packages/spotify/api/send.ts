import { readFields, ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { sendApiRequest } from "../client";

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
    throw new ToolError("invalid_input", "Invalid Spotify API path.");
  }
  const { accessToken } = await readFields("spotify", fields, context);
  return sendApiRequest(request, accessToken);
};
