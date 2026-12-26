import type { ApiConnector } from "@agent-tools/internal/api";
import { ALL_SCOPES } from "../access";
import saved from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { send } from "./send";

const file = saved as {
  calls: ApiConnector["calls"];
  leftOut: ApiConnector["leftOut"];
};

const conferenceSecret =
  /^(?:pin|passcode|access[_-]?code|meeting[_-]?code|pwd|password)$/i;

function hasJoinSecret(value: string): boolean {
  try {
    const address = new URL(value);
    return (
      Boolean(address.password) ||
      [
        ...address.searchParams.keys(),
        ...new URLSearchParams(address.hash.slice(1)).keys(),
      ].some((key) => conferenceSecret.test(key)) ||
      /;(?:pin|passcode|password|pwd)=/i.test(address.pathname)
    );
  } catch {
    return false;
  }
}

export const api: ApiConnector = {
  calls: file.calls,
  leftOut: file.leftOut,
  config,
  update: description.update,
  scopes: ALL_SCOPES,
  send,
  secretField: (_path, name) =>
    conferenceSecret.test(name) || name.toLowerCase() === "pkcs12",
  answerField: (_call, _name, value) =>
    typeof value === "string" && hasJoinSecret(value) ? "[hidden]" : value,
};
