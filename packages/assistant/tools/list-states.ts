import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listStates } from "../operations/states";
import { domain } from "./inputs";

export const listStatesTool = defineAssistantTool({
  name: "assistant_list_states",
  description:
    "List Home Assistant's entities with their state and attributes. Without a domain this is long: to find something, use assistant_search_states.",
  effect: "read",
  input: z.strictObject({ domain }),
  run: (query, client) => listStates(client, query.domain),
});
