import {
  type DelegatedAnswer,
  delegatedDecisions,
} from "../db/approval-answers";
import {
  digestOf,
  listSent,
  readSender,
  type Sender,
  type SentMessage,
  saveMessage,
} from "../db/messages";
import { ask } from "../decisions/ask";
import { quoted } from "../notify/quoted";
import { QUESTION, TASK, TITLES } from "./kinds";
import { type GivenWords, LONGEST_TEXT, wordsIn } from "./words";

/** Longer than most names. It leaves room for the text next to it. */
const SHORT_NAME = 20;

function shortOf(name: string): string {
  const characters = Array.from(name);
  return characters.length > SHORT_NAME
    ? `${characters.slice(0, SHORT_NAME).join("").trimEnd()}…`
    : name;
}

/**
 * Puts what an agent needs in front of the owner, and tells their devices. The
 * same words again, while they still wait, are the same message.
 */
export async function askOwner(sender: Sender, given: GivenWords) {
  const words = wordsIn(given);
  const { userId } = sender;
  const kind = words.answers.length > 0 ? QUESTION : TASK;
  const digest = digestOf(sender, words);
  const from = await readSender(sender);
  // Once it's over, the page only has this. So it also says whose words they are.
  const named = `${shortOf(from)}: ${words.text}`;
  const notice = {
    title: TITLES[kind],
    from,
    text: `asks: ${quoted(words.text, LONGEST_TEXT)}`,
    isMessage: true,
  };
  let isNew = false;
  const id = await ask(
    userId,
    { kind, about: digest, notice, named },
    async (transaction, id) => {
      await saveMessage(transaction, {
        ...sender,
        ...words,
        ...{ id, kind, digest },
      });
      isNew = true;
    },
  );
  return {
    id,
    state: "waiting",
    note: isNew
      ? "It waits for the owner now, for as long as they need. That can take hours, so go on with something else. Later, messages_list_sent says what came of it."
      : "The same message still waits for the owner, so nothing was sent again.",
  };
}

/** What an agent reads of one that it sent. */
const reportOf = (
  {
    id,
    status,
    text,
    steps,
    answers,
    picked,
    wrote,
    createdAt,
    changedAt,
  }: SentMessage,
  delegated: DelegatedAnswer | undefined,
) => ({
  id,
  state: status,
  text,
  ...(steps !== undefined && { steps }),
  ...(answers.length > 0 && { answers }),
  sentAt: createdAt,
  ...(status !== "waiting" && { endedAt: changedAt }),
  ...(picked !== undefined && { picked }),
  ...(wrote !== undefined && { wrote }),
  ...(delegated && {
    answeredForOwner: {
      by: delegated.agentName,
      at: delegated.answeredAt.toISOString(),
      text: delegated.answer,
    },
  }),
});

/** An agent's own messages, with what came of each. */
export async function sentBy(sender: Sender) {
  const messages = await listSent(sender);
  const answered = messages.filter(
    ({ status }) =>
      status === "answered" || status === "done" || status === "declined",
  );
  const delegated = await delegatedDecisions(
    sender.userId,
    answered.map(({ id }) => id),
  );
  return messages.map((message) =>
    reportOf(message, delegated.get(message.id)),
  );
}
