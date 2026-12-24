import type { ServedConnector } from "@agent-tools/internal";
import { isSurelyProtect } from "./client";
import { connect } from "./connect";
import { tools } from "./tools";

export const served: ServedConnector = {
  service: "protect",
  find: { addressOn: (host) => `https://${host}`, isAt: isSurelyProtect },
  tools,
  async status(context) {
    const client = await connect(context);
    const { nvr, cameras } = await client.everything();
    return {
      console: nvr.name ?? null,
      version: typeof nvr.version === "string" ? nvr.version : null,
      cameras: String(cameras.length),
    };
  },
};
