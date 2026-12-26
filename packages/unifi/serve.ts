import { type ServedConnector, ToolError } from "@agent-tools/internal";
import { isNetwork, isSurelyNetwork } from "./client";
import { connect } from "./connect";
import { checkStatus } from "./operations/controller";
import { cutsOffHome } from "./own-api";
import { tools } from "./tools";

export const served: ServedConnector = {
  service: "unifi",
  find: {
    addressOn: (host) => `https://${host}`,
    isAt: isNetwork,
    isSurelyAt: isSurelyNetwork,
  },
  homeApi: {
    device: (saved) => ({
      label: "UniFi",
      address: saved.address ?? "",
      acceptSelfSigned: saved.acceptSelfSigned,
    }),
    isAt: isNetwork,
    pathOf: (path) => `/proxy/network/integration${path}`,
    headers: (saved) => {
      if (!saved.apiKey) {
        throw new ToolError(
          "missing_key",
          "No unifi API key yet. Add it on the Connectors page.",
        );
      }
      return { "x-api-key": saved.apiKey };
    },
    own: (request, saved, ownAddresses) =>
      cutsOffHome(request, saved, ownAddresses),
  },
  tools,
  status: async (context) => checkStatus(await connect(context)),
};
