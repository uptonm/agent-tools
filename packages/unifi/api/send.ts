import { readFields, sendLocalApi } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { fields } from "../connect";
import generated from "./calls.json";

export const send: ApiConnector["send"] = async (request, context) => {
  const { apiKey } = await readFields("unifi", fields, context);
  return sendLocalApi(
    context.userId,
    "unifi",
    generated.calls as ApiConnector["calls"],
    request,
    apiKey,
  );
};
