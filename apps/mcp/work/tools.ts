import { defineTool, type Tool, type ToolContext } from "@agent-tools/internal";
import { z } from "zod";
import { listOffered, readOffered, type Who } from "./offered";

/** A part's tools always get who calls them. */
function whoCalls({ userId, calledBy }: ToolContext): Who {
  if (!calledBy) throw new Error("Tasks has to know who calls.");
  return { userId, ...calledBy };
}

const listTasksTool = defineTool({
  name: "tasks_list_tasks",
  description:
    "List the tasks that are ready and that you could take, the most urgent first. They're issues in the owner's Linear. You only see those whose needs the owner allows you.",
  effect: "read",
  input: z.strictObject({
    limit: z
      .int()
      .min(1)
      .max(100)
      .default(30)
      .describe("How many to return at most."),
  }),
  run: ({ limit }, context) => listOffered(whoCalls(context), limit),
});

const getTaskTool = defineTool({
  name: "tasks_get_task",
  description:
    "Read one task that is ready and that you could take: its text, what it needs, and when it's done.",
  effect: "read",
  input: z.strictObject({
    task: z
      .string()
      .trim()
      .regex(/^[A-Za-z][A-Za-z0-9]*-\d+$/, "Must be a task such as ENG-123.")
      .transform((task) => task.toUpperCase())
      .describe("The task, such as ENG-123, from tasks_list_tasks."),
  }),
  run: ({ task }, context) => readOffered(whoCalls(context), task),
});

export const taskTools: readonly Tool[] = [listTasksTool, getTaskTool];
