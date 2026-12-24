import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../assistant-tool";
import { planItemRemoval } from "../operations/to-do";
import { toDoItem, toDoList } from "./inputs";

export const removeTodoItemTool = definePreviewedTool({
  name: "assistant_remove_todo_item",
  description:
    "Remove an item from a Home Assistant to-do list for good. To mark it as done, use assistant_update_todo_item. Needs confirm: true.",
  effect: "destructive",
  careful: "Deletes",
  input: z.strictObject({ list: toDoList, item: toDoItem }),
  action: ({ list, item }) => `remove "${item}" from the list "${list}"`,
  ...planned(planItemRemoval),
});
