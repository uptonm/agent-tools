import { readFields } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { sendLocalApi } from "@agent-tools/internal/home-api-sender";
import { fields } from "../connect";
import generated from "./calls.json";
import { hideCredentialReplies } from "./secrets";

export const send: ApiConnector["send"] = async (request, context) => {
  const saved = await readFields("unifi", fields, context);
  const { response, secrets } = await sendLocalApi(
    context.userId,
    "unifi",
    generated.calls as ApiConnector["calls"],
    request,
    saved,
  );
  return {
    response: await hideCredentialReplies(response, request.path),
    secrets,
  };
};
