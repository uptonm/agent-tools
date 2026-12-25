import type { ApiConnector } from "@agent-tools/internal/api";
import { SCOPES } from "../connection";
import calls from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { send } from "./send";

export const api: ApiConnector = {
  calls: calls as ApiConnector["calls"],
  config,
  update: description.update,
  scopes: SCOPES,
  send,
};
