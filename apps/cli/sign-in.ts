import { createHash, randomBytes } from "node:crypto";
import { platform } from "node:os";
import { setTimeout } from "node:timers/promises";
import { machineNameOf, type NewAgent, ToolError } from "@agent-tools/internal";
import { AGENT_TOKEN_START } from "./agent-token";
import {
  askToConnect,
  askToLetIn,
  getAgentAnswer,
  getMachineAnswer,
} from "./hosted-app";
import { agentFile, FILE, prepareLogin, type SavedLogin } from "./saved-login";

/** Without characters that nobody would see, because the app refuses those. */
export const visibleName = (name: string) =>
  name
    .slice(0, 100)
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "")
    .trim() || "Unnamed";

/** The app says itself when the time is up. This is for when it can't be reached. */
const LONGEST_WAIT_MS = 11 * 60_000;

type Answer = "waiting" | "yes" | "denied" | "expired";

/** Asks until the owner has answered. An answer that gets lost costs nothing: it asks again. */
async function waitForAnswer(
  getAnswer: () => Promise<Answer>,
): Promise<Exclude<Answer, "waiting">> {
  const start = Date.now();
  while (Date.now() - start < LONGEST_WAIT_MS) {
    // Most people answer in the first minute.
    await setTimeout(Date.now() - start < 60_000 ? 1_000 : 3_000);
    const answer = await getAnswer().catch((error) => {
      if (error instanceof ToolError && error.code === "upstream") {
        return "waiting" as const;
      }
      throw error;
    });
    if (answer !== "waiting") return answer;
  }
  return "expired";
}

/** Ctrl-C, being told to stop, and a terminal that somebody closes. */
const STOPS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");

interface Asking {
  /** What's saved once the owner said yes, and not before. */
  login: SavedLogin;
  /** The file that it's saved in. Nothing else on this machine is touched. */
  file: string;
  /** Sends the request, and returns the code that the owner compares. */
  ask: (tokenHash: string) => Promise<string>;
  getAnswer: () => Promise<Answer>;
  show: (link: string, code: string) => void;
  /** What to say when they said no, and what to call what couldn't be saved. */
  denied: string;
  what: string;
  /** The command that starts it again. */
  again: string;
  /** Where the owner takes it back, when it got in but couldn't be saved here. */
  undoAt: string;
}

/**
 * Asks the owner for a sign-in, and saves it once they said yes. The saved one
 * stays as it is until then.
 *
 * The CLI makes the token itself, and the app only saves its hash. While it
 * waits, it asks with the token, which opens nothing before the owner says yes.
 * No token travels back, so whoever sees the link or the code gets nothing.
 */
async function askAndSave({
  login,
  file,
  ask,
  getAnswer,
  show,
  denied,
  what,
  again,
  undoAt,
}: Asking): Promise<SavedLogin> {
  // Before asking. Otherwise a full disk would leave a sign-in behind that
  // nobody can use.
  const saved = await prepareLogin(login, file);
  const stop = () => {
    saved.discard();
    process.exit(130);
  };
  // Not `once`: a second one that comes at the same moment would end it before it's done here.
  for (const signal of STOPS) process.on(signal, stop);
  try {
    const code = await ask(hashOf(login.token));
    show(`${login.app}/device?user_code=${code}`, code);
    const answer = await waitForAnswer(getAnswer);
    if (answer !== "yes") {
      const why =
        answer === "expired" ? `The code expired. Run: ${again}` : denied;
      throw new ToolError("signed_out", why);
    }
    await saved.keep().catch((cause) => {
      throw new ToolError(
        "internal",
        `${what} got in, but its sign-in can't be saved. Take it back at ${undoAt}, then try again.`,
        { cause },
      );
    });
    return login;
  } catch (error) {
    saved.discard();
    throw error;
  } finally {
    for (const signal of STOPS) process.off(signal, stop);
  }
}

/**
 * Asks the owner to connect this machine under a name, and saves its login.
 * `show` gets the link and the code to put in front of them. `again` is the
 * command that starts it again.
 */
export function signIn(
  app: string,
  name: string,
  show: (link: string, code: string) => void,
  again = "agent-tools login",
): Promise<SavedLogin> {
  const login = {
    app,
    token: `atm_${randomBytes(32).toString("base64url")}`,
  };
  return askAndSave({
    login,
    file: FILE,
    ask: (tokenHash) =>
      askToConnect(app, {
        tokenHash,
        name: visibleName(machineNameOf(visibleName(name))),
        system: platform(),
      }),
    getAnswer: async () => {
      const answer = await getMachineAnswer(login);
      return answer === "connected" ? "yes" : answer;
    },
    show,
    denied: "You chose not to connect this machine.",
    what: "This machine",
    again,
    undoAt: `${app}/machines`,
  });
}

/** What an agent's CLI found where it runs, and what it calls the place. */
export type AgentAsks = Omit<NewAgent, "tokenHash" | "system" | "machine"> & {
  machine: string;
};

/**
 * Asks the owner to let in an agent on this machine, and saves its sign-in in
 * a file of its own. The machine's own sign-in and every other agent's stay as
 * they are: all that this ever replaces is an older sign-in of the same agent.
 * Its token begins in its own way, so no version of the app ever takes it for
 * a machine's, which would be the owner.
 */
export function signInAgent(
  app: string,
  { machine, ...agent }: AgentAsks,
  show: (link: string, code: string) => void,
): Promise<SavedLogin> {
  const login = {
    app,
    token: `${AGENT_TOKEN_START}${randomBytes(32).toString("base64url")}`,
    agent: agent.name,
  };
  return askAndSave({
    login,
    file: agentFile(agent.name),
    ask: (tokenHash) =>
      askToLetIn(app, {
        ...agent,
        tokenHash,
        machine: visibleName(machine),
        system: platform(),
      }),
    getAnswer: async () => {
      const answer = await getAgentAnswer(login);
      return answer === "allowed" ? "yes" : answer;
    },
    show,
    denied: `Its owner chose not to allow ${agent.name}.`,
    what: agent.name,
    again: `agent-tools agent add ${agent.name}`,
    undoAt: `${app}/agents`,
  });
}
