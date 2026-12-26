import type { ApiConnector } from "@agent-tools/internal/api";
import saved from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { send } from "./send";

const file = saved as {
  calls: ApiConnector["calls"];
  leftOut: ApiConnector["leftOut"];
};

export const api: ApiConnector = {
  calls: file.calls,
  leftOut: file.leftOut,
  config,
  update: description.update,
  send,
  secretField: (path, name) =>
    /^webhook[_-]?id$/i.test(name) ||
    (path === "/api/config/core/check_config" &&
      /^(?:errors|warnings)$/.test(name)),
};
