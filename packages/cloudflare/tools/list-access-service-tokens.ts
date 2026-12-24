import { z } from "zod";
import { defineCloudflareTool } from "../cloudflare-tool";
import { listServiceTokens } from "../operations/access";
import { limit } from "./inputs";

export const listAccessServiceTokensTool = defineCloudflareTool({
  name: "cloudflare_list_access_service_tokens",
  description:
    "List the service tokens of Cloudflare Access: their names, when they expire and when they were last used. Never the tokens themselves.",
  effect: "read",
  input: z.strictObject({ limit: limit(50) }),
  run: async (input, { client, account }) =>
    listServiceTokens(client, await account(), input.limit),
});
