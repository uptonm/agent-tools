import { z } from "zod";
import { defineCloudflareTool } from "../cloudflare-tool";
import { listApplications } from "../operations/access";
import { limit } from "./inputs";

export const listAccessApplicationsTool = defineCloudflareTool({
  name: "cloudflare_list_access_applications",
  description:
    "List the applications that Cloudflare Access protects, each with its addresses and policies.",
  effect: "read",
  input: z.strictObject({ limit: limit(50) }),
  run: async (input, { client, account }) =>
    listApplications(client, await account(), input.limit),
});
