import { z } from "zod";
import { defineCloudflareTool } from "../cloudflare-tool";
import { listZones } from "../operations/zones";
import { limit } from "./inputs";

export const listZonesTool = defineCloudflareTool({
  name: "cloudflare_list_zones",
  description: "List the domains on Cloudflare, each with its status.",
  effect: "read",
  input: z.strictObject({ limit: limit(50) }),
  run: (input, { client }) => listZones(client, input.limit),
});
