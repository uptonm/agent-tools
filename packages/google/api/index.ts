import type { ApiConnector } from "@agent-tools/internal/api";
import { ALL_SCOPES } from "../access";
import saved from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { send } from "./send";

const file = saved as {
  calls: ApiConnector["calls"];
  leftOut: NonNullable<ApiConnector["leftOut"]>;
};

export const api: ApiConnector = {
  calls: file.calls,
  leftOut: file.leftOut,
  config,
  update: description.update,
  scopes: ALL_SCOPES,
  send,
};
