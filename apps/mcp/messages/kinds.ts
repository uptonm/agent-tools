import { createHash } from "node:crypto";
import { endMessage, readMessage, type SavedMessage } from "../db/messages";
import {
  type Asked,
  type DecisionKind,
  NotAgain,
  type Shown,
} from "../decisions/kind";

/** Their entries in `decision-kinds.ts`. */
export const TASK = "message-task";
export const QUESTION = "message-question";
export const MESSAGE_UPDATE = "message-update";

/** In our own words, on the lock screen and on the page. */
export const TITLES = { [TASK]: "Task", [QUESTION]: "Question" } as const;

const stamp = (...parts: string[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("base64url");

/** Stands for one answer of one message. */
const choiceFor = ({ id }: Pick<SavedMessage, "id">, answer: string) =>
  stamp(id, answer);

/** All of the agent's words are in one box: first what the notification had. */
function shownOf(message: SavedMessage, title: string, { said }: Asked): Shown {
  const {
    id,
    agentId,
    text,
    steps,
    answers,
    agentName,
    agentSignInName,
    agentReturnsTo,
  } = message;
  const from = { agentId, name: agentName, returnsTo: agentReturnsTo };
  const choices = answers
    .map((words) => ({ value: choiceFor(message, words), words, from }))
    .filter(({ value }) => said?.answer !== "choice" || value === said.choice);
  return {
    title,
    from,
    words: steps === undefined ? text : `${text}\n\n${steps}`,
    ...(choices.length > 0 && { choices }),
    // Nothing that an agent wrote ever changes. What it calls itself can.
    version: stamp(id, agentSignInName, agentReturnsTo),
  };
}

/** Undefined once the agent can't hear of it any more. A version from before messages only disconnects the agent. */
const showAs =
  (kind: keyof typeof TITLES) =>
  async (asked: Asked): Promise<Shown | undefined> => {
    const message = await readMessage(asked);
    return message && message.status !== "ended" && !message.isDisconnected
      ? shownOf(message, TITLES[kind], asked)
      : undefined;
  };

async function find(asked: Asked): Promise<SavedMessage> {
  const message = await readMessage(asked);
  if (message) return message;
  throw new NotAgain("This message isn't there any more.", "ours");
}

const askedByAgent = async (asked: Asked, agentId: string) =>
  (await readMessage(asked))?.agentId === agentId;

const dropped = async (asked: Asked) => endMessage(await find(asked), "ended");

// An answer only notes something for the agent that asked, and does nothing
// else. So nothing here compares versions: the words are what the owner saw.
// `endMessage` notes it once, however often it's tried.

/** Something for the owner to do. A no is that they won't, with a sentence if they wrote one. */
export const taskKind = {
  askedByAgent,
  keepHistory: true,
  show: showAs(TASK),
  noWords: "reason",
  async yes(asked) {
    await endMessage(await find(asked), "done");
  },
  async no(asked, wrote) {
    await endMessage(await find(asked), "declined", wrote ? { wrote } : {});
  },
  dropped,
} satisfies DecisionKind;

/** Something for the owner to answer. A no is none of its answers, with a sentence if they wrote one. */
export const questionKind = {
  askedByAgent,
  keepHistory: true,
  show: showAs(QUESTION),
  noWords: "answer",
  async choose(asked, choice) {
    const message = await find(asked);
    const picked = message.answers.find(
      (answer) => choiceFor(message, answer) === choice,
    );
    if (picked === undefined) {
      throw new NotAgain("That isn't one of its answers.", "ours");
    }
    await endMessage(message, "answered", { picked });
  },
  async no(asked, wrote) {
    await endMessage(await find(asked), "answered", wrote ? { wrote } : {});
  },
  dropped,
} satisfies DecisionKind;
