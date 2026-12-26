import { type ServedConnector, ToolError } from "@agent-tools/internal";
import { isHomeAssistant } from "./client";
import { connect } from "./connect";
import { filterHomeAnswer } from "./home-api-filter";
import { checkStatus } from "./operations/config";
import { signIn } from "./sign-in";
import { tools } from "./tools";

export const served: ServedConnector = {
  service: "assistant",
  find: { addressOn: (host) => `http://${host}:8123`, isAt: isHomeAssistant },
  homeApi: {
    device: ({ address = "", acceptSelfSigned }) => ({
      label: "Home Assistant",
      address,
      acceptSelfSigned,
    }),
    isAt: isHomeAssistant,
    pathOf: (path) => (path === "/api" ? "/api/" : path),
    filter: filterHomeAnswer,
    headers: ({ accessToken, token }) => {
      const usable = accessToken ?? token;
      if (usable) return { authorization: `Bearer ${usable}` };
      throw new ToolError(
        "missing_key",
        "Home Assistant isn't connected. Connect it on the Connectors page.",
      );
    },
  },
  tools,
  status: async (context) => checkStatus(await connect(context)),
  signIn,
};
