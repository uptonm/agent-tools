import type { ApiConnector } from "@agent-tools/internal/api";
import generated from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { present } from "./present";
import { answerField, secretField } from "./secrets";
import { send } from "./send";

export const api: ApiConnector = {
  calls: generated.calls as ApiConnector["calls"],
  leftOut: generated.leftOut as ApiConnector["leftOut"],
  config,
  update: description.update,
  present: (call, tool) => present(api, call, tool),
  secretField,
  answerField,
  send,
};
