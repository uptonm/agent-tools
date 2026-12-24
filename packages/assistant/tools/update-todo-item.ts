import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../assistant-tool";
import { planItemUpdate, STATUSES } from "../operations/to-do";
import { due, text, toDoItem, toDoList } from "./inputs";

export const updateTodoItemTool = definePreviewedTool({
  name: "assistant_update_todo_item",
  description:
    "Mark an item on a Home Assistant to-do list as done or open again, or change its text, due date or description. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      list: toDoList,
      item: toDoItem,
      status: z.enum(STATUSES).optional().describe("Whether it's done."),
      rename: text().optional().describe("The new text."),
      due,
      description: text().optional().describe("The new description."),
    })
    .refine(
      ({ list: _list, item: _item, ...changes }) =>
        Object.values(changes).some((value) => value !== undefined),
      "Nothing to change. Send at least one field.",
    ),
  action: ({ list, item }) => `change "${item}" on the list "${list}"`,
  ...planned(planItemUpdate),
});
