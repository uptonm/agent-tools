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
  secretField: (path, name, call) => {
    if (name === "override_event_webhooks_url") return true;
    const makesInvite =
      call?.method === "POST" && /^\/channels\/[^/]+\/invites$/.test(path);
    return (
      !makesInvite &&
      (name === "vanity_url_code" ||
        name === "instant_invite" ||
        (name === "code" &&
          /(?:\/invites|\/vanity-url|\/widget)(?:\/|$)/.test(path)))
    );
  },
  answerField({ path }, name, value, object) {
    if (
      path.endsWith("/audit-logs") &&
      (name === "old_value" || name === "new_value") &&
      (object.key === "code" || object.key === "vanity_url_code")
    )
      return "[hidden]";
    return value;
  },
};
