import { z } from "zod";
import { defineCloudflareTool } from "../cloudflare-tool";
import { listPolicies } from "../operations/access";
import { limit, text } from "./inputs";

export const listAccessPoliciesTool = defineCloudflareTool({
  name: "cloudflare_list_access_policies",
  description:
    "List who Cloudflare Access lets in: the policies of one application, or else the ones that applications share.",
  effect: "read",
  input: z.strictObject({
    application: text()
      .optional()
      .describe("The application's exact name or its ID."),
    limit: limit(50),
  }),
  run: async (input, { client, account }) =>
    listPolicies(client, await account(), input),
});
