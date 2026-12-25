import { hostname } from "node:os";
import { parseArgs } from "node:util";
import { describeError, machineNameOf, ToolError } from "@agent-tools/internal";
import { isAgentToken } from "./agent-token";
import { chooseApp } from "./login";
import { type Looked, look } from "./look";
import { checked, namedAgent } from "./named-agent";
import { FILE, isSignInOf, readSaved, type SavedLogin } from "./saved-login";
import { signInAgent, visibleName } from "./sign-in";
import { installSkill } from "./skill";

const USAGE =
  "Usage: agent-tools agent add <name> [--machine <name>] [--app <address>]";

const ROOT_BY: Record<NonNullable<Looked["rootBy"]>, string> = {
  root: "it runs as root",
  sudo: "sudo asks it for no password",
  docker: "it may use Docker",
};

function read(argv: string[]) {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      options: { app: { type: "string" }, machine: { type: "string" } },
      allowPositionals: true,
    });
    return { ...values, words: positionals };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new ToolError("invalid_input", `${message}\n${USAGE}`, { cause });
  }
}

/** The agent to add: the one given, which has to be the one that the call names, if it names one. */
function nameOf(given: string | undefined): string {
  const named = namedAgent();
  if (!given && !named) throw new ToolError("invalid_input", USAGE);
  const name = given ? checked(given, "The name") : named;
  if (!name || (named && name !== named)) {
    throw new ToolError(
      "invalid_input",
      `This call is from ${named}, so it can't add ${given}. Nothing was done.`,
    );
  }
  return name;
}

const note = (...lines: string[]) =>
  lines
    .map((line, index) => `  ${index ? "    " : "note"}  ${line}`)
    .join("\n");

/** What's saved here now, and what becomes of it. Said before anything is asked. */
function aboutSaved(name: string, saved: SavedLogin | undefined): string[] {
  if (!saved) return [];
  if (isSignInOf(saved, name)) {
    return [
      note(
        `${name} has a sign-in here already. It works until the owner allows`,
        "this one. Then it ends, and they pick again what the agent may do.",
      ),
    ];
  }
  // By the token, whatever name the file has next to it.
  if (isAgentToken(saved.token)) {
    return [
      note(
        `${saved.agent ?? "Another agent"}'s sign-in is saved here, in ${FILE}.`,
        `${name}'s takes its place once the owner allows it.`,
      ),
    ];
  }
  return [
    note(
      `The owner's own sign-in is saved here, in ${FILE}.`,
      `${name}'s takes its place once the owner allows it, and not before.`,
      "The owner's still works after that, for whoever kept a copy.",
      `Only the owner can end it: ${saved.app}/machines`,
    ),
  ];
}

/** `agent-tools agent add <name>`: asks the owner to let in an agent that runs here, with a sign-in of its own. */
async function add(argv: string[]): Promise<void> {
  const { app: givenApp, machine: givenMachine, words } = read(argv);
  if (words.length > 1) throw new ToolError("invalid_input", USAGE);
  const name = nameOf(words[0]);
  // Whoever's it is. A call that names an agent may not use it, but may say that it's there.
  const saved = await readSaved().catch(() => undefined);
  const app = chooseApp(givenApp, saved?.app, `agent add ${name}`);
  // As the hosted app will save it, so that what this prints is what the owner reads.
  const machine = visibleName(
    machineNameOf(visibleName(givenMachine ?? hostname())),
  );

  console.log("Looking at this machine. Nothing is changed yet.");
  const found = await look(undefined, () =>
    console.log(
      note(
        "It asks sudo whether it would run a command without a password",
        '("sudo -n true"). Some machines write that down as an attempt.',
      ),
    ),
  ).catch((error) => {
    if (!(error instanceof ToolError)) throw error;
    // What it looked at may still not have answered, and would keep this from ending.
    console.error(describeError(error));
    process.exit(1);
  });

  console.log(
    [
      `  Agent    ${name}`,
      `  Machine  ${machine}${givenMachine ? "" : "   (to call it something else: --machine <name>)"}`,
      `  User     ${found.runsAs}${found.inContainer ? ", in a container" : ""}`,
      ...(found.rootBy
        ? [
            note(
              `${name} can become root here: ${ROOT_BY[found.rootBy]}.`,
              "Root can read every sign-in on this machine. The owner sees this.",
            ),
          ]
        : []),
      ...aboutSaved(name, saved),
      "",
    ].join("\n"),
  );

  await signInAgent(app, { ...found, name, machine }, (link, code) => {
    console.log("Its owner opens this link and chooses what it may do:");
    console.log(`  ${link}`);
    console.log(`Check that the page shows this code: ${code}`);
    console.log("Waiting for the owner to allow it...");
  });

  console.log(`${name} on ${machine} is in.`);
  if (saved && !isAgentToken(saved.token)) {
    console.log(
      `The owner's sign-in that was saved here still works. To end it: ${saved.app}/machines`,
    );
  }
  // The sign-in worked, whatever happens here. `agent-tools skill` says why it can't.
  const told = await installSkill().catch(() => []);
  if (told.length > 0) {
    console.log(`${told.join(" and ")} can now find agent-tools.`);
  }
}

export function agent([command, ...rest]: string[]): Promise<void> {
  if (command !== "add") throw new ToolError("invalid_input", USAGE);
  return add(rest);
}
