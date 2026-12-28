import type { ApiConnector } from "@agent-tools/internal/api";
import { authentication, bindPersonal, refuseRoute } from "./auth";
import saved from "./calls.json";
import { config } from "./config";
import description from "./description.json";
import { secretField } from "./secrets";
import { bindSend, send } from "./send";

const file = saved as {
  calls: ApiConnector["calls"];
  leftOut: ApiConnector["leftOut"];
};

export const api: ApiConnector = {
  calls: file.calls,
  leftOut: file.leftOut,
  config,
  update: description.update,
  bindSend,
  present(call, tool) {
    const mode = authentication(call);
    if (!tool.apiDetails) return tool;
    function checkAuthorization(raw: unknown) {
      if (
        Object.keys(Object(raw)).some((key) =>
          /^(authorization|headers)$/i.test(key.trim()),
        )
      )
        refuseRoute();
    }
    function check(raw: unknown) {
      checkAuthorization(raw);
      tool.check(raw);
      if (mode === "Personal access token") bindPersonal(call, tool.clean(raw));
    }
    return {
      ...tool,
      apiDetails: { ...tool.apiDetails, authentication: mode },
      check,
      async run(raw, context) {
        checkAuthorization(raw);
        return tool.run(raw, context);
      },
    };
  },
  send,
  secretField,
};
