import { sendLocalApi } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import generated from "./calls.json";

// These HTTP endpoints are public. Kuma uses its saved login on Socket.IO.
export const send: ApiConnector["send"] = (request, { userId }) =>
  sendLocalApi(
    userId,
    "uptime-kuma",
    generated.calls as ApiConnector["calls"],
    request,
  );
