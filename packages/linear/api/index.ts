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
  secretField: (_path, name) =>
    name === "calendarHash" || name === "cycleCalenderUrl",
  answerField({ path }, name, value, object) {
    if (
      name !== "url" ||
      (object.__typename !== "Webhook" &&
        !/^\/(?:query\/webhooks?$|mutation\/webhook)/.test(path))
    )
      return value;
    if (typeof value !== "string") return "[hidden]";
    try {
      return new URL(value).host || "[hidden]";
    } catch {
      return "[hidden]";
    }
  },
};
