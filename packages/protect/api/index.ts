import type { ApiConnector } from "@agent-tools/internal/api";
import generated from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { secretField } from "./secrets";
import { send } from "./send";

const { calls, leftOut } = generated as Pick<ApiConnector, "calls" | "leftOut">;

export const api: ApiConnector = {
  calls,
  leftOut,
  config,
  update: description.update,
  send,
  secretField,
};
