import { readFields, ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { sendLocalApi } from "@agent-tools/internal/home-api-sender";
import { fields } from "../connect";
import generated from "./calls.json";
import { hideStreamAddresses } from "./secrets";

export const send: ApiConnector["send"] = async (request, context) => {
  const { apiKey, address, acceptSelfSigned } = await readFields(
    "protect",
    fields,
    context,
  );
  if (!apiKey) {
    throw new ToolError(
      "missing_key",
      "No protect API key yet. Add it on the Connectors page.",
    );
  }
  const { response, secrets } = await sendLocalApi(
    context.userId,
    "protect",
    generated.calls as ApiConnector["calls"],
    request,
    { address, apiKey, acceptSelfSigned },
  );
  return {
    response: await hideStreamAddresses(response, request.path),
    secrets,
  };
};
