import { sendLocalApi } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import generated from "./calls.json";

export const send: ApiConnector["send"] = async (request, context) => {
  const { accessToken, token } = await context.keys.read(
    context.userId,
    "assistant",
  );
  return sendLocalApi(
    context.userId,
    "assistant",
    generated.calls as ApiConnector["calls"],
    request,
    ...[accessToken, token].filter((value) => value !== undefined),
  );
};
