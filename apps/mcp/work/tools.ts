import { defineTool, type Tool, type ToolContext } from "@agent-tools/internal";
import { z } from "zod";
import { addTask } from "./add";
import { finish, giveBack, sayWhere, take } from "./claims";
import type { Who } from "./held";
import { HOW_TO_WRITE_NEEDS } from "./needs-format";
import { listOffered, readOffered } from "./offered";

/** A part's tools always get who calls them. */
function whoCalls({ userId, calledBy }: ToolContext): Who {
  if (!calledBy) throw new Error("Tasks has to know who calls.");
  return { userId, ...calledBy };
}

const text = () => z.string().trim().min(1);

const taskRef = text()
  .regex(/^[A-Za-z][A-Za-z0-9]*-\d+$/, "Must be a task such as ENG-123.")
  .transform((task) => task.toUpperCase());

/** For what's about the task that the caller holds. */
const heldTask = taskRef
  .optional()
  .describe(
    "The task, such as ENG-123. Only needed when you hold more than one.",
  );

const listTasksTool = defineTool({
  name: "tasks_list_tasks",
  description:
    "List the tasks that are ready and that you could take, the most urgent first, and the one you hold. They're issues in the owner's Linear. You only see those whose needs the owner allows you.",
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
    "Read one task that you hold or could take: its text, what it needs, when it's done, and what those who tried it before said.",
  effect: "read",
  input: z.strictObject({
    task: taskRef.describe("The task, such as ENG-123, from tasks_list_tasks."),
  }),
  run: ({ task }, context) => readOffered(whoCalls(context), task),
});

const takeTaskTool = defineTool({
  name: "tasks_take_task",
  title: "Take a task",
  description:
    "Claim a task before you start on it. One claim wins, and you hold one task at a time. Then say where you are at least every 30 minutes, or the task is taken back. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    task: taskRef.describe("The task, such as ENG-123, from tasks_list_tasks."),
  }),
  action: ({ task }) => `take the task ${task}`,
  run: ({ task }, context) => take(whoCalls(context), task),
});

const sayWhereTool = defineTool({
  name: "tasks_say_where_it_is",
  title: "Say where a task is",
  description:
    "Say in a line where you are with the task you hold. That keeps your claim for another 30 minutes, and the owner sees the line. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    where: text().max(500).describe("Where you are, in a line."),
    task: heldTask,
  }),
  privateInputs: ["where"],
  action: ({ task }) => `say where ${task ?? "the task you hold"} is`,
  run: (input, context) =>
    sayWhere(whoCalls(context), { task: input.task, where: input.where }),
});

const finishTaskTool = defineTool({
  name: "tasks_finish_task",
  title: "Finish a task",
  description:
    "Say that the task you hold is done, and show what you made. It needs at least one link, such as the pull request, unless you added a task or a part while you held it. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    report: text()
      .max(4000)
      .describe(
        "What you did and how you checked it against its done-when line.",
      ),
    links: text()
      .optional()
      .describe(
        "What you made, as addresses that start with https://, with commas in between. They're put on the issue in Linear.",
      ),
    task: heldTask,
  }),
  // The links are on the issue in Linear, and nowhere here.
  privateInputs: ["report", "links"],
  action: ({ task }) => `finish ${task ?? "the task you hold"}`,
  run: ({ task, report, links }, context) =>
    finish(whoCalls(context), { task, report, links }),
});

const giveBackTaskTool = defineTool({
  name: "tasks_give_back_task",
  title: "Give a task back",
  description:
    "Give the task you hold back, so that somebody else can take it. Say why. If you lacked access, say what was missing: the task needs that from then on. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    report: text()
      .max(4000)
      .describe("Why, and how far you got. Whoever tries next reads it."),
    failed: z
      .boolean()
      .default(false)
      .describe(
        "True when you tried and it didn't work. False when you didn't get to try, such as without access.",
      ),
    missing: text()
      .optional()
      .describe(`What you would have needed. ${HOW_TO_WRITE_NEEDS}`),
    task: heldTask,
  }),
  privateInputs: ["report"],
  action: ({ task, failed }) =>
    failed
      ? `say that ${task ?? "the task you hold"} failed`
      : `give ${task ?? "the task you hold"} back`,
  run: ({ task, report, failed, missing }, context) =>
    giveBack(whoCalls(context), { task, report, failed, missing }),
});

const addTaskTool = defineTool({
  name: "tasks_add_task",
  title: "Add a task",
  description:
    "Add a task to the owner's Linear. It waits in the backlog there until the owner moves it to what's ready, so no agent can take it before. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    title: text().max(200).describe("What is to do, in a few words."),
    description: text()
      .optional()
      .describe("What whoever takes it has to know, in Markdown."),
    doneWhen: text()
      .max(500)
      .optional()
      .describe("How anybody can tell that it's done, in a line."),
    needs: text()
      .optional()
      .describe(
        `What an agent has to be allowed, to take it. ${HOW_TO_WRITE_NEEDS}`,
      ),
    partOf: taskRef
      .optional()
      .describe("The task that it's a part of, such as ENG-123."),
    after: taskRef
      .optional()
      .describe("A task that has to be done before this one, such as ENG-123."),
    team: text()
      .optional()
      .describe(
        "The team's key in Linear, such as ENG. Defaults to the team of the task that it's a part of, and then to the default team on the Connectors page.",
      ),
  }),
  privateInputs: ["description", "doneWhen"],
  action: ({ title }) => `add the task "${title}"`,
  run: (task, context) =>
    addTask(whoCalls(context), {
      ...{ title: task.title, description: task.description },
      ...{ doneWhen: task.doneWhen, team: task.team },
      ...{ partOf: task.partOf, after: task.after, needs: task.needs },
    }),
});

export const taskTools: readonly Tool[] = [
  listTasksTool,
  getTaskTool,
  takeTaskTool,
  sayWhereTool,
  finishTaskTool,
  giveBackTaskTool,
  addTaskTool,
];
