import { ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { sendLocalApi } from "@agent-tools/internal/home-api-sender";
import { needsStateFilter } from "../home-api-filter";
import generated from "./calls.json";

export const send: ApiConnector["send"] = async (request, context) => {
  const { address, acceptSelfSigned, accessToken, token } =
    await context.keys.read(context.userId, "assistant");
  const usable = accessToken ?? token;
  if (!address || !usable) {
    throw new ToolError(
      "missing_key",
      "Connect Home Assistant on the Connectors page.",
    );
  }
  const reply = await sendLocalApi(
    context.userId,
    "assistant",
    generated.calls as ApiConnector["calls"],
    request,
    { address, acceptSelfSigned, accessToken: usable },
    usable,
  );
  if (needsStateFilter(request) && !reply.filtered) {
    await reply.response.body?.cancel();
    throw new ToolError(
      "home_box_outdated",
      "Update agent-tools on the machine at home to read these states safely.",
    );
  }
  return reply;
};
