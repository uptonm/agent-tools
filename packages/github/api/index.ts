import type { ApiConnector } from "@agent-tools/internal/api";
import { authentication } from "./auth";
import saved from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { secretField } from "./secrets";
import { bindSend, send } from "./send";

const file = saved as {
  calls: ApiConnector["calls"];
  leftOut: ApiConnector["leftOut"];
};

export const api: ApiConnector = {
  calls: file.calls,
  leftOut: file.leftOut,
  config,
  update: description.update,
  bindSend,
  present(call, tool) {
    const mode = authentication(call);
    return tool.apiDetails
      ? { ...tool, apiDetails: { ...tool.apiDetails, authentication: mode } }
      : tool;
  },
  send,
  secretField,
};
