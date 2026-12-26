import { hostname } from "node:os";
import { parseArgs } from "node:util";
import { describeError, machineNameOf, ToolError } from "@agent-tools/internal";
import { isAgentToken } from "./agent-token";
import {
  addToClaudeSettings,
  appOf,
  claudeLine,
  claudeSettingsFile,
  codexLines,
  lookAtClaudeSettings,
} from "./app-settings";
import { chooseApp } from "./login";
import { type Looked, look } from "./look";
import { checked, namedAgent, SETTING } from "./named-agent";
import {
  agentFile,
  FILE,
  readAgents,
  readSaved,
  type SavedLogin,
} from "./saved-login";
import { signInAgent, visibleName } from "./sign-in";
import { installSkill } from "./skill";

const USAGE =
  "Usage: agent-tools agent add <name> [--machine <name>] [--app <address>] [--no-settings]";

const ROOT_BY: Record<NonNullable<Looked["rootBy"]>, string> = {
  root: "it runs as root",
  sudo: "sudo asks it for no password",
  docker: "it may use Docker",
};

function read(argv: string[]) {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      options: {
        app: { type: "string" },
        machine: { type: "string" },
        "no-settings": { type: "boolean" },
      },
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

/**
 * What's saved here now, and what becomes of it. Said before anything is
 * asked. The agent's sign-in gets a file of its own, so the only one that it
 * ever replaces is an older one of the same agent.
 */
function aboutSaved(
  name: string,
  own: { file: string } | undefined,
  saved: SavedLogin | undefined,
): string[] {
  const theirs = own
    ? [
        note(
          `${name} has a sign-in here already. It works until the owner allows`,
          "this one. Then it ends, and they pick again what the agent may do.",
        ),
      ]
    : [];
  // The one from before each agent had a file is the machine's file itself.
  if (!saved || own?.file === FILE) return theirs;
  // By the token, whatever name the file has next to it.
  const whose = isAgentToken(saved.token)
    ? `${saved.agent ?? "Another agent"}'s sign-in`
    : "This machine's own sign-in";
  return [
    ...theirs,
    note(
      `${whose} is saved in ${FILE}.`,
      `It stays as it is. ${name}'s is saved next to it, in a file of its own.`,
    ),
  ];
}

/**
 * What becomes of the settings of the agent's own app, said before anything is
 * asked: the line and the file when it would be added, and otherwise why the
 * file stays as it is. Nothing is written here.
 */
async function aboutSettings(name: string, leaves: boolean): Promise<string[]> {
  if (appOf(name) !== "Claude Code" || leaves) return [];
  const found = await lookAtClaudeSettings(name);
  if (found.result === "added") {
    return [
      note(
        `Once ${name} is in, this adds one line to Claude Code's settings,`,
        "so that every command that Claude Code runs names it:",
        `  ${claudeLine(name)}`,
        `in ${found.file}. The rest of that file stays as it is.`,
        "To leave the file alone: --no-settings",
      ),
    ];
  }
  const byHand = `Once ${name} is in, this prints how to name it by hand.`;
  if (found.result === "there") {
    return [
      note(
        `Claude Code's settings name ${name} already, so they stay as they are:`,
        found.file,
      ),
    ];
  }
  if (found.result === "another") {
    return [
      note(
        `Claude Code's settings name another agent, ${visibleName(found.names)}, so they stay as they are:`,
        found.file,
        byHand,
      ),
    ];
  }
  return [
    note(`Claude Code's settings stay as they are: ${found.why}.`, byHand),
  ];
}

const BY_HAND = (name: string) => [
  `To call as ${name}, put --as before the command, or set ${SETTING} where it runs:`,
  `  agent-tools --as ${name} <command>`,
  `  ${SETTING}=${name}`,
];

/** Makes the agent's own app name it, or says how. After the owner allowed it. */
async function nameInApp(name: string, leaves: boolean): Promise<string[]> {
  const app = appOf(name);
  if (app === "Codex") {
    return [
      "To make every command that Codex runs name it, add this to ~/.codex/config.toml:",
      ...codexLines(name).map((line) => `  ${line}`),
      'If that file has a [shell_environment_policy] already, add the value to its "set".',
    ];
  }
  if (app !== "Claude Code") return BY_HAND(name);
  const byHand = (why: string) => [
    why,
    `To make every command that Claude Code runs name it, add this to ${claudeSettingsFile()}:`,
    `  ${claudeLine(name)}`,
  ];
  if (leaves) return byHand("Claude Code's settings were left alone.");
  const added = await addToClaudeSettings(name);
  if (added.result === "added") {
    return [
      `Claude Code's settings now name it: ${added.file}`,
      "A session that's open may need a restart to see that.",
    ];
  }
  if (added.result === "there") {
    return [`Claude Code's settings name it already: ${added.file}`];
  }
  if (added.result === "another") {
    return [
      `Claude Code's settings name another agent, ${visibleName(added.names)}, and were left alone: ${added.file}`,
      ...BY_HAND(name),
    ];
  }
  return byHand(`Claude Code's settings were left alone: ${added.why}.`);
}

/** `agent-tools agent add <name>`: asks the owner to let in an agent that runs here, with a sign-in of its own. */
async function add(argv: string[]): Promise<void> {
  const { app: givenApp, machine: givenMachine, words, ...flags } = read(argv);
  const leavesSettings = flags["no-settings"] === true;
  if (words.length > 1) throw new ToolError("invalid_input", USAGE);
  const name = nameOf(words[0]);
  // Whoever's it is. A call that names an agent may not use it, but may say that it's there.
  const saved = await readSaved().catch(() => undefined);
  const own = await readAgents(name);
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
      `  File     ${agentFile(name)}`,
      ...aboutSaved(name, own, saved),
      ...(await aboutSettings(name, leavesSettings)),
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
  for (const line of await nameInApp(name, leavesSettings)) console.log(line);
  if (saved) {
    console.log(
      `A call that names nobody uses the sign-in in ${FILE}, not ${name}'s.`,
    );
  } else {
    console.log("A call that names nobody has no sign-in here.");
    // Unless something names it for every command already: this call's own setting, or Claude Code's.
    const isNamed =
      namedAgent() === name ||
      (appOf(name) === "Claude Code" &&
        (await lookAtClaudeSettings(name)).result === "there");
    if (!isNamed) {
      console.log(
        `Set ${SETTING}=${name} once where ${name} runs, and every call from there is ${name}'s.`,
      );
    }
  }
  console.log(
    `To see whether it works, run this from inside the agent: agent-tools who`,
  );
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
