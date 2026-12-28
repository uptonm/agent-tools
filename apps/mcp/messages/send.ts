import {
  type DelegatedAnswer,
  delegatedDecisions,
  delegatedIdentity,
} from "../db/approval-answers";
import {
  digestOf,
  listSent,
  type MessageWords,
  markMessageRecorded,
  readMessage,
  readSender,
  type Sender,
  type SentMessage,
  saveMessage,
  tidyMessages,
  waitingMessages,
} from "../db/messages";
import { ask, record } from "../decisions/ask";
import { quoted } from "../notify/quoted";
import { isOwnerUpdate } from "../texts/owner-update";
import { MESSAGE_UPDATE, QUESTION, TASK, TITLES } from "./kinds";
import { type GivenWords, LONGEST_TEXT, wordsIn } from "./words";

/** Longer than most names. It leaves room for the text next to it. */
const SHORT_NAME = 20;

function shortOf(name: string): string {
  const characters = Array.from(name);
  return characters.length > SHORT_NAME
    ? `${characters.slice(0, SHORT_NAME).join("").trimEnd()}…`
    : name;
}

const isUpdate = ({ text, steps, answers }: MessageWords) =>
  steps === undefined && answers.length === 0 && isOwnerUpdate(text);

const shownUpdate = (
  text: string,
  version: string,
  from: { agentId: string; name: string; returnsTo: string },
) => ({
  title: "Message update",
  words: text,
  version,
  from: { agentId: from.agentId, name: from.name, returnsTo: from.returnsTo },
});

/**
 * Puts what an agent needs in front of the owner, and tells their devices. The
 * same words again, while they still wait, are the same message.
 */
export async function askOwner(
  sender: Sender,
  given: GivenWords & { readonly reason?: "test" | "access" | undefined },
) {
  const words = wordsIn(given);
  const { userId } = sender;
  const kind = words.answers.length > 0 ? QUESTION : TASK;
  const digest = digestOf(sender, words);
  const from = await readSender(sender);
  if (isUpdate(words)) {
    const id = await record(
      userId,
      {
        kind: MESSAGE_UPDATE,
        about: digest,
        shown: shownUpdate(words.text, digest, {
          ...from,
          agentId: sender.agentId,
        }),
      },
      async (transaction, id) => {
        await saveMessage(
          transaction,
          { ...sender, ...words, id, kind: MESSAGE_UPDATE, digest },
          "recorded",
        );
        return true;
      },
    );
    return {
      id,
      state: "recorded",
      note: "It was recorded in Decided. Nothing waits and nobody was notified.",
    };
  }
  // Once it's over, the page only has this. So it also says whose words they are.
  const named = `${shortOf(from.name)}: ${words.text}`;
  const notice = {
    reason: kind === QUESTION ? "question" : (given.reason ?? "access"),
    title: TITLES[kind],
    from: from.name,
    text: `asks: ${quoted(words.text, LONGEST_TEXT)}`,
    isMessage: true,
  } as const;
  let isNew = false;
  const id = await ask(
    userId,
    {
      kind,
      about: digest,
      notice,
      named,
      askedBy: { agentId: sender.agentId },
    },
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

/** Reclassifies old updates and keeps their text and sender in Decided. */
export async function tidyOwnerMessages(): Promise<void> {
  for (const waiting of await waitingMessages(TASK)) {
    const message = await readMessage(waiting).catch(() => undefined);
    if (message?.status !== "waiting" || !isUpdate(message)) continue;
    await record(
      message.userId,
      {
        kind: MESSAGE_UPDATE,
        about: message.digest,
        replaces: TASK,
        shown: shownUpdate(message.text, message.digest, {
          agentId: message.agentId,
          name: message.agentName,
          returnsTo: message.agentReturnsTo,
        }),
      },
      (transaction, id) =>
        id === message.id
          ? markMessageRecorded(transaction, message)
          : Promise.resolve(false),
    );
  }
  await tidyMessages();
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
      ...delegatedIdentity(delegated),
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
