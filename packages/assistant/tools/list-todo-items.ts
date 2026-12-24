import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listItems, STATUSES } from "../operations/to-do";
import { looseRef } from "./inputs";

export const listTodoItemsTool = defineAssistantTool({
  name: "assistant_list_todo_items",
  description:
    "List what's on Home Assistant's to-do and shopping lists. Without a list, it returns all of them.",
  effect: "read",
  input: z.strictObject({
    list: looseRef("to-do list").optional(),
    status: z
      .enum(STATUSES)
      .optional()
      .describe("Only these. Both by default."),
  }),
  run: (input, client) => listItems(client, input),
});
