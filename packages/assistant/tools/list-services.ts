import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listServices } from "../operations/services";
import { domain } from "./inputs";

export const listServicesTool = defineAssistantTool({
  name: "assistant_list_services",
  description:
    "List the services Home Assistant offers, with the data each one takes. Give a domain, or this is long.",
  effect: "read",
  input: z.strictObject({ domain }),
  run: (query, client) => listServices(client, query.domain),
});
