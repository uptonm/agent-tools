import { type ServedConnector, ToolError } from "@agent-tools/internal";
import { isProtect, isSurelyProtect } from "./client";
import { connect } from "./connect";
import { checkStatus } from "./operations/status";
import { tools } from "./tools";

export const served: ServedConnector = {
  service: "protect",
  find: {
    addressOn: (host) => `https://${host}`,
    isAt: isProtect,
    isSurelyAt: isSurelyProtect,
  },
  homeApi: {
    device: (saved) => ({
      label: "UniFi Protect",
      address: saved.address ?? "",
      acceptSelfSigned: saved.acceptSelfSigned,
    }),
    isAt: isProtect,
    pathOf: (path) => `/proxy/protect/integration${path}`,
    headers: (saved) => {
      if (!saved.apiKey) {
        throw new ToolError(
          "missing_key",
          "No protect API key yet. Add it on the Connectors page.",
        );
      }
      return { "x-api-key": saved.apiKey };
    },
  },
  tools,
  status: async (context) => checkStatus(await connect(context)),
};
