import type { ServedConnector } from "@agent-tools/internal";
import { isSurelyNetwork } from "./client";
import { connect } from "./connect";
import { checkStatus } from "./operations/controller";
import { tools } from "./tools";

export const served: ServedConnector = {
  service: "unifi",
  find: { addressOn: (host) => `https://${host}`, isAt: isSurelyNetwork },
  tools,
  status: async (context) => checkStatus(await connect(context)),
};
