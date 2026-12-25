import { createHash, randomBytes } from "node:crypto";
import { platform } from "node:os";
import { setTimeout } from "node:timers/promises";
import { type MachineAnswer, ToolError } from "@agent-tools/internal";
import { askToConnect, getMachineAnswer } from "./hosted-app";
import { prepareLogin, type SavedLogin } from "./saved-login";

/** Without characters that nobody would see, because the app refuses those. */
const visibleName = (name: string) =>
  name
    .slice(0, 100)
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "")
    .trim() || "Unnamed";

/** The app says itself when the time is up. This is for when it can't be reached. */
const LONGEST_WAIT_MS = 11 * 60_000;

/** Asks until the owner has answered. An answer that gets lost costs nothing: it asks again. */
async function waitForAnswer(
  login: SavedLogin,
): Promise<Exclude<MachineAnswer, "waiting">> {
  const start = Date.now();
  while (Date.now() - start < LONGEST_WAIT_MS) {
    // Most people answer in the first minute.
    await setTimeout(Date.now() - start < 60_000 ? 1_000 : 3_000);
    const answer = await getMachineAnswer(login).catch((error) => {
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

const REFUSALS = {
  denied: "You chose not to connect this machine.",
  expired: "The code expired.",
};

/**
 * Asks the owner to connect this machine under a name, and saves its login.
 * `show` gets the link and the code to put in front of them. `again` is the
 * command that starts it again.
 *
 * The machine makes its token itself, and the app only saves its hash. While it
 * waits, it asks with the token, which opens nothing before the owner says yes.
 * No token travels back, so whoever sees the link or the code gets nothing.
 */
export async function signIn(
  app: string,
  name: string,
  show: (link: string, code: string) => void,
  again = "agent-tools login",
): Promise<SavedLogin> {
  const login = {
    app,
    token: `atm_${randomBytes(32).toString("base64url")}`,
  };
  // Before asking. Otherwise a full disk would leave a machine behind that
  // nobody can use.
  const saved = await prepareLogin(login);
  const stop = () => {
    saved.discard();
    process.exit(130);
  };
  // Not `once`: a second one that comes at the same moment would end it before it's done here.
  for (const signal of STOPS) process.on(signal, stop);
  try {
    const code = await askToConnect(app, {
      tokenHash: createHash("sha256").update(login.token).digest("hex"),
      name: visibleName(name),
      system: platform(),
    });
    show(`${app}/device?user_code=${code}`, code);
    const answer = await waitForAnswer(login);
    if (answer !== "connected") {
      const how = answer === "expired" ? ` Run: ${again}` : "";
      throw new ToolError("signed_out", `${REFUSALS[answer]}${how}`);
    }
    await saved.keep().catch((cause) => {
      throw new ToolError(
        "internal",
        `This machine was connected, but its sign-in can't be saved. Revoke it at ${app}/machines, then try again.`,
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
