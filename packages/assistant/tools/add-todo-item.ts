import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { addItem } from "../operations/to-do";
import { due, text, toDoList } from "./inputs";

export const addTodoItemTool = defineAssistantTool({
  name: "assistant_add_todo_item",
  description:
    "Add an item to a to-do or shopping list in Home Assistant. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    list: toDoList,
    item: text().describe("What to add."),
    due,
    description: text()
      .optional()
      .describe("More about it. Not every list keeps it."),
  }),
  action: ({ list, item }) => `add "${item}" to the list "${list}"`,
  run: (input, client) => addItem(client, input),
});
