import type { ApiConnector } from "@agent-tools/internal/api";
import saved from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { present } from "./present";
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
  present,
  secretField: (_path, name) =>
    /^(?:SessionId|WebCode|AccountKey|AccountToken|AuthorizationCode|UserIdHashCode)$/i.test(
      name,
    ),
};
