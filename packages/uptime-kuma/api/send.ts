import { readFields } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { sendLocalApi } from "@agent-tools/internal/home-api-sender";
import { fields } from "../connect";
import generated from "./calls.json";

// These HTTP endpoints are public. Kuma uses its saved login on Socket.IO.
export const send: ApiConnector["send"] = async (request, context) => {
  const { address, acceptSelfSigned } = await readFields(
    "uptime-kuma",
    fields,
    context,
  );
  return sendLocalApi(
    context.userId,
    "uptime-kuma",
    generated.calls as ApiConnector["calls"],
    request,
    { address, acceptSelfSigned },
  );
};
