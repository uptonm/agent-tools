import type { ServedConnector } from "@agent-tools/internal";
import { connect } from "./connect";
import { homeApi } from "./home-api";
import { checkStatus } from "./operations/status";
import { tools } from "./tools";

export const served: ServedConnector = {
  service: "sonos",
  tools,
  status: async (context) => checkStatus(await connect(context)),
  homeApi,
};
