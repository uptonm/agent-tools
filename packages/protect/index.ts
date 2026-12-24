import type { HomeBoxConnector } from "@agent-tools/internal";
import { isSurelyProtect } from "./client";
import { connect, fields } from "./connect";
import { cameraTools } from "./tools/cameras";
import { eventTools } from "./tools/events";
import { lightTools } from "./tools/lights";
import { listTools } from "./tools/lists";

export const protect: HomeBoxConnector = {
  service: "protect",
  label: "UniFi Protect",
  about: "cameras, doorbells, locks and motion",
  runsOn: "home-box",
  fields,
  find: { addressOn: (host) => `https://${host}`, isAt: isSurelyProtect },
  tools: [...listTools, ...eventTools, ...cameraTools, ...lightTools],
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
