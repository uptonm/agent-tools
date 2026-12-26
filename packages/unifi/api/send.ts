import { readFields } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { sendLocalApi } from "@agent-tools/internal/home-api-sender";
import { fields } from "../connect";
import generated from "./calls.json";

export const send: ApiConnector["send"] = async (request, context) => {
  const saved = await readFields("unifi", fields, context);
  return sendLocalApi(
    context.userId,
    "unifi",
    generated.calls as ApiConnector["calls"],
    request,
    saved,
  );
};
