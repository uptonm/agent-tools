import type { ApiConnector } from "@agent-tools/internal/api";
import saved from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { own } from "./own";
import { secretField } from "./secrets";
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
  send,
  own,
  secretField,
};
