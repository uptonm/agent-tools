import { ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { personalRoute, retiredImport } from "../personal";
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
    const entry = personalRoute(call.name);
    if (mode === "Retired") {
      const refuse = (): never => {
        throw new ToolError("not_allowed", retiredImport);
      };
      return {
        ...tool,
        description: retiredImport,
        apiDetails: {
          ...tool.apiDetails,
          authentication: mode,
          hasCurrent: false,
        },
        hasPreview: false,
        check: refuse,
        run: refuse,
        describe: refuse,
      };
    }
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
      apiDetails: {
        ...tool.apiDetails,
        authentication: mode,
        ...(entry && { personalScopes: entry.scopes, hasCurrent: false }),
      },
      ...(entry && {
        hasPreview: false,
        async describe(raw: unknown) {
          check(raw);
          return { action: call.title, preview: undefined };
        },
      }),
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
