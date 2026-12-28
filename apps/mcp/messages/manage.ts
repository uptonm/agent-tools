import { randomUUID } from "node:crypto";
import {
  definePlannedTool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { asLines } from "../approvals/as-lines";
import {
  digestOf,
  readMessage,
  retireMessage,
  saveMessage,
} from "../db/messages";
import { tell, toSave } from "../decisions/ask";
import { LONGEST_SENTENCE } from "../decisions/kind";
import { findDecision } from "../decisions/look";
import { retireDecision } from "../decisions/withdraw";
import { QUESTION, TASK } from "./kinds";
import { waitingMessage } from "./send";
import { LONGEST_STEPS, LONGEST_TEXT, wordsIn } from "./words";

function sender({ userId, calledBy }: ToolContext) {
  if (!calledBy || !("agentId" in calledBy) || calledBy.onMachine)
    throw new ToolError("not_allowed", "Use a separately granted MCP agent.");
  return Promise.resolve({ userId, agentId: calledBy.agentId });
}

const target = z.strictObject({
  id: z.uuid(),
  version: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  reason: z.string().min(1).max(LONGEST_SENTENCE).regex(/\S/),
});
const update = target.extend({
  text: z.string().min(1).max(LONGEST_TEXT),
  steps: z.string().max(LONGEST_STEPS).optional(),
  answers: z.string().max(1000).optional(),
});

function unavailable(): never {
  throw new ToolError(
    "invalid_input",
    "That version of your message is no longer waiting.",
  );
}

async function messagePlan(
  values: z.infer<typeof target> & Partial<z.infer<typeof update>>,
  who: Awaited<ReturnType<typeof sender>>,
) {
  const { id, version, reason, text, steps, answers } = values;
  const message = await readMessage({ ...who, id });
  if (
    message?.agentId !== who.agentId ||
    message.isDisconnected ||
    message.status !== "waiting" ||
    message.digest !== version ||
    (message.kind !== TASK && message.kind !== QUESTION)
  )
    unavailable();
  const decision = await findDecision(who.userId, id, { onlyLooks: true });
  if (
    decision?.status !== "waiting" ||
    decision.isUnreadable ||
    !decision.shown ||
    decision.about !== version ||
    decision.kind !== message.kind ||
    !decision.askedBy ||
    !("agentId" in decision.askedBy) ||
    decision.askedBy.agentId !== who.agentId
  )
    unavailable();
  const { shown } = decision;
  const words =
    text === undefined ? undefined : wordsIn({ text, steps, answers });
  const digest = words && digestOf(who, words);
  if (digest === version)
    throw new ToolError("invalid_input", "The message hasn't changed.");
  const replacement =
    words && digest
      ? waitingMessage(who, words, digest, { name: message.agentName })
      : undefined;
  const replacementId = replacement && randomUUID();
  return {
    description: asLines({
      reason,
      original: {
        text: message.text,
        steps: message.steps,
        answers: message.answers,
      },
      replacement: words,
    }),
    async apply() {
      const moved = await retireDecision(
        decision,
        shown,
        {
          reason,
          seen: version,
          actor: {
            agentId: who.agentId,
            name: message.agentName,
            returnsTo: message.agentReturnsTo,
            delegated: false,
          },
        },
        undefined,
        replacement && replacementId
          ? { ...toSave(replacement), id: replacementId }
          : undefined,
        async (transaction) => {
          await retireMessage(
            transaction,
            message,
            replacement ? "superseded" : "withdrawn",
          );
          if (replacement && replacementId && words) {
            await saveMessage(transaction, {
              ...who,
              ...words,
              id: replacementId,
              kind: replacement.kind,
              digest: replacement.about,
            });
          }
        },
      );
      if (!moved) unavailable();
      if (replacement && replacementId) {
        tell(who.userId, replacement, replacementId);
        return { id, state: "superseded", supersededBy: replacementId };
      }
      return { id, state: "withdrawn" };
    },
  };
}

export const withdrawMessage = definePlannedTool(
  {
    name: "messages_withdraw",
    effect: "destructive",
    startsOff: true,
    careful: "Withdraws a message",
    input: target,
    privateInputs: ["reason"],
    description:
      "Withdraw your own waiting task or question and keep its history. Use the id and version from messages_list_sent. Needs confirm: true.",
    action: ({ id }) => `withdraw message ${id}`,
    plan: messagePlan,
  },
  sender,
);

export const updateMessage = definePlannedTool(
  {
    name: "messages_update",
    effect: "destructive",
    startsOff: true,
    careful: "Replaces a waiting message",
    input: update,
    privateInputs: ["reason", "text", "steps", "answers"],
    description:
      "Replace your own waiting task or question with new text, optional steps and two to four optional answers on separate lines. Keeps the original in history. The owner must answer the new message separately. Use the id and version from messages_list_sent. Needs confirm: true.",
    action: ({ id }) => `replace message ${id}`,
    plan: messagePlan,
  },
  sender,
);
