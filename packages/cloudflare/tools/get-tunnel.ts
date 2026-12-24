import { z } from "zod";
import { defineCloudflareTool } from "../cloudflare-tool";
import { getTunnel } from "../operations/tunnels";
import { text } from "./inputs";

export const getTunnelTool = defineCloudflareTool({
  name: "cloudflare_get_tunnel",
  description:
    "Get one Cloudflare Tunnel: its status, its connections, and its routes, each with the address and the service behind it.",
  effect: "read",
  input: z.strictObject({
    tunnel: text().describe("The tunnel's exact name or its ID."),
  }),
  run: async ({ tunnel }, { client, account }) =>
    getTunnel(client, await account(), tunnel),
});
