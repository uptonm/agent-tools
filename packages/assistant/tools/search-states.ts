import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { searchStates } from "../operations/states";
import { domain, text } from "./inputs";

export const searchStatesTool = defineAssistantTool({
  name: "assistant_search_states",
  description:
    "Find Home Assistant entities by a part of their name or id, with their state.",
  effect: "read",
  input: z.strictObject({
    query: text().describe("A part of the name or entity id."),
    domain,
  }),
  run: (input, client) => searchStates(client, input.query, input.domain),
});
