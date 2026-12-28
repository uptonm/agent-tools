import {
  defineTool,
  type Tool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { ASK_TOOL, type Sender } from "../db/messages";
import { updateMessage, withdrawMessage } from "./manage";
import { askOwner, sentBy } from "./send";
import { LONGEST_ANSWER, LONGEST_STEPS, LONGEST_TEXT } from "./words";

/** Only an agent has somebody to write to. Every CLI signs in as the owner. */
function senderOf({ userId, calledBy }: ToolContext): Sender {
  if (calledBy && "agentId" in calledBy) {
    return { userId, agentId: calledBy.agentId };
  }
  throw new ToolError(
    "not_allowed",
    "Only an agent that signed in by itself can use this. This sign-in counts as the owner, as every CLI does, and nobody writes to themselves.",
  );
}

const askTool = defineTool({
  name: ASK_TOOL,
  title: "Send you a task or a question",
  description:
    "Ask the owner for something that only they can do, or for an answer that you can't work without. They get a notification, and it waits on their Approvals page until they answer. To a task, they say that it's done or that they won't do it. They read it, and so does an agent that they let read all of Approvals. It approves nothing, whatever they answer: when a call needs their approval, make that call, and they're asked by themselves. Leave updates and thanks in your thread. A clear update or acknowledgment by itself, without steps or answers, is recorded in Decided and sends no notification. messages_list_sent says what came of it: a task that they won't do is declined there, with their reason if they gave one. Needs confirm: true.",
  effect: "write",
  careful: "Reaches your phone",
  input: z.strictObject({
    text: z
      .string()
      .min(1)
      .max(LONGEST_TEXT)
      .describe(
        `What you need from them, in one short sentence, up to ${LONGEST_TEXT} characters. A lock screen shows it, so put nothing private in it.`,
      ),
    steps: z
      .string()
      .max(LONGEST_STEPS)
      .optional()
      .describe(
        `How to do it, or what they need to know, up to ${LONGEST_STEPS} characters. Only the page shows it, as plain text with its line breaks. They can tap an address that starts with http:// or https://, and see all of it before it opens. On a line of its own or in <…>, it's taken exactly as you write it. In a sentence, a mark at its end counts as the sentence's.`,
      ),
    answers: z
      .string()
      .max(1_000)
      .optional()
      .describe(
        `Makes it a question: two to four answers to tap, one on each line, up to ${LONGEST_ANSWER} characters each. They can also write something else. Without it, it's a task, with the buttons Done and Not doing it.`,
      ),
    reason: z
      .enum(["test", "access"])
      .optional()
      .describe(
        "How to group a task in the owner's Notifications log. Use test when they need to try something. Other tasks use access. A message with answers is always a question.",
      ),
  }),
  privateInputs: ["text", "steps", "answers"],
  action: ({ answers }) =>
    answers === undefined
      ? "send the owner a task"
      : "send the owner a question",
  run: (input, context) => askOwner(senderOf(context), input),
});

const listTool = defineTool({
  name: "messages_list_sent",
  title: "See what came of its own messages",
  description:
    "List your messages to the owner and what came of them. An update or acknowledgment can be recorded without waiting for an answer. A declined task is one that won't be done: don't go on as if it were done. It can include a reason. A question has what the owner or an agent answering for them picked or wrote. If an agent answered, answeredForOwner gives their name, the time and the exact answer. With neither, none of the answers fit. Done only means that they pressed Done, and an answer only says what they prefer: none of it approves anything. You see your own messages alone, up to 30 days after they ended.",
  effect: "read",
  input: z.strictObject({}),
  run: async (_, context) => ({ messages: await sentBy(senderOf(context)) }),
});

export const messageTools: readonly Tool[] = [
  askTool,
  listTool,
  withdrawMessage,
  updateMessage,
];
