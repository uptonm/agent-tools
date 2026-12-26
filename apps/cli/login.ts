import { hostname } from "node:os";
import { ToolError } from "@agent-tools/internal";
import { isAgentToken } from "./agent-token";
import { readFlags } from "./args";
import { leadingOn } from "./home-connection/names";
import { getWho } from "./hosted-app";
import { namedAgent } from "./named-agent";
import {
  agentFile,
  FILE,
  prepareLogin,
  readSaved,
  type SavedLogin,
} from "./saved-login";
import { signIn } from "./sign-in";
import { installSkill } from "./skill";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Which hosted app to use: the one given, or the one this machine used last.
 * `command` is what to run with `--app` when there's neither.
 */
export function chooseApp(
  given: string | undefined,
  last: string | undefined,
  command: string,
): string {
  const app = given ?? last;
  if (!app) {
    throw new ToolError(
      "invalid_input",
      `Say which app to use: agent-tools ${command} --app https://...`,
    );
  }
  const url = URL.parse(app);
  const isSafe =
    url?.protocol === "https:" || LOOPBACK.has(url?.hostname ?? "");
  if (!url || !isSafe) {
    throw new ToolError("invalid_input", "--app must be an https:// address.");
  }
  return url.origin;
}

/**
 * What the new sign-in counts as. The owner picked that on the page where they
 * connected this machine, and only the hosted app knows it: so this asks, and
 * says nothing that it wasn't told.
 */
async function whatItBecame(
  login: SavedLogin,
  name: string,
): Promise<string[]> {
  const signedIn = `Signed in as ${name}.`;
  // An app from before this, or one that can't be reached now. The sign-in worked all the same.
  const who = await getWho(login).catch(() => undefined);
  if (who?.is === "owner") {
    return [signedIn, "A call from here counts as you, with no limits."];
  }
  if (who?.is === "home-connection") {
    return [signedIn, "It's only for Home Connection, and can't use any tool."];
  }
  if (who?.is === "agent" && who.unnamed) {
    return [
      signedIn,
      "A call from here counts as Unnamed, not as you. It may do what you picked for Unnamed on this machine.",
      ...(who.page ? [`You change that at ${who.page}`] : []),
      'To count as you here, run agent-tools login again and pick "Count it as me".',
    ];
  }
  return [signedIn];
}

/**
 * An agent's sign-in that a version from before each agent had a file saved in
 * the machine's own. It moves to the agent's file, where it keeps working, so
 * that the machine's own sign-in doesn't take it away.
 */
async function keepAgents(saved: SavedLogin): Promise<string | undefined> {
  const { agent } = saved;
  if (!agent) return undefined;
  const file = agentFile(agent);
  if (await readSaved(file).catch(() => undefined)) return undefined;
  const kept = await prepareLogin(saved, file);
  await kept.keep();
  return file;
}

export async function login(argv: string[]): Promise<void> {
  const flags = readFlags(argv, {
    app: { type: "string" },
    for: { type: "string" },
  });
  // The sign-in that `serve` runs with, by hand. The page then asks nothing about what it counts as.
  const isForHomeConnection = flags.for === "home-connection";
  if (flags.for !== undefined && !isForHomeConnection) {
    throw new ToolError(
      "invalid_input",
      "--for only takes home-connection. Nothing was done.",
    );
  }
  const named = namedAgent();
  if (named) {
    // An agent that runs this would ask its owner for everything.
    throw new ToolError(
      "invalid_input",
      `login signs this machine in as its owner, and this call is from ${named}. Nothing was done. For ${named}: agent-tools agent add ${named}`,
    );
  }
  // Only for the address. One that can't be read is as good as none.
  const saved = await readSaved().catch(() => undefined);
  const app = chooseApp(flags.app, saved?.app, "login");
  const name = hostname();
  if (saved && isAgentToken(saved.token)) {
    const whose = `${saved.agent ?? "An agent"}'s sign-in`;
    const keptIn = await keepAgents(saved).catch(() => undefined);
    console.log(
      keptIn
        ? `${whose} was saved in ${FILE}. It's in ${keptIn} now, and works as before with --as ${saved.agent}.`
        : `${whose} is saved in ${FILE}. This machine's own takes its place there.`,
    );
  }
  const signedIn = await signIn(app, name, (link, code) => {
    console.log(`Open ${isForHomeConnection ? leadingOn(link) : link}`);
    console.log(`Check that the page shows this code: ${code}`);
    if (!isForHomeConnection) {
      console.log(
        'The page asks what this sign-in counts as: "Unnamed", or "Count it as me".',
      );
    }
    console.log("Waiting for you to connect this machine...");
  });
  for (const line of await whatItBecame(signedIn, name)) console.log(line);
  // The sign-in worked, whatever happens here. `agent-tools skill` says why it can't.
  const told = await installSkill().catch(() => []);
  if (told.length > 0) {
    console.log(`${told.join(" and ")} can now find agent-tools.`);
  }
}
