import type { ApiConnector } from "@agent-tools/internal/api";
import { OPTIONAL_SCOPES, TOOL_SCOPES } from "../scopes";
import saved from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { own } from "./own";
import { secretField } from "./secrets";
import { sendFor } from "./send";

const file = saved as {
  calls: ApiConnector["calls"];
  leftOut: ApiConnector["leftOut"];
};

export const api: ApiConnector = {
  calls: file.calls,
  leftOut: file.leftOut,
  config,
  update: description.update,
  scopes: [...Object.keys(TOOL_SCOPES), ...Object.keys(OPTIONAL_SCOPES)],
  send: sendFor(file.calls),
  own,
  secretField,
};
