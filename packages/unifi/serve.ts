import type { ServedConnector } from "@agent-tools/internal";
import { isNetwork, isSurelyNetwork } from "./client";
import { connect } from "./connect";
import { checkStatus } from "./operations/controller";
import { tools } from "./tools";

export const served: ServedConnector = {
  service: "unifi",
  find: {
    addressOn: (host) => `https://${host}`,
    isAt: isNetwork,
    isSurelyAt: isSurelyNetwork,
  },
  tools,
  status: async (context) => checkStatus(await connect(context)),
};
