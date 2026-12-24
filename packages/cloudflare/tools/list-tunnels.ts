import { z } from "zod";
import { defineCloudflareTool } from "../cloudflare-tool";
import { listTunnels } from "../operations/tunnels";
import { limit } from "./inputs";

export const listTunnelsTool = defineCloudflareTool({
  name: "cloudflare_list_tunnels",
  description:
    "List the Cloudflare Tunnels, each with its status: healthy, degraded, down, or inactive when it never ran.",
  effect: "read",
  input: z.strictObject({ limit: limit(50) }),
  run: async (input, { client, account }) =>
    listTunnels(client, await account(), input.limit),
});
