import type { ServedConnector } from "@agent-tools/internal";
import { isSurelyProtect } from "./client";
import { connect } from "./connect";
import { checkStatus } from "./operations/status";
import { tools } from "./tools";

export const served: ServedConnector = {
  service: "protect",
  find: { addressOn: (host) => `https://${host}`, isAt: isSurelyProtect },
  tools,
  status: async (context) => checkStatus(await connect(context)),
};
