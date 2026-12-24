import { z } from "zod";
import { defineCloudflareTool } from "../cloudflare-tool";
import { getZone } from "../operations/zones";
import { zoneRef } from "./inputs";

export const getZoneTool = defineCloudflareTool({
  name: "cloudflare_get_zone",
  description:
    "Get one domain on Cloudflare: its status, account and name servers.",
  effect: "read",
  input: z.strictObject({ zone: zoneRef }),
  run: ({ zone }, { client }) => getZone(client, zone),
});
