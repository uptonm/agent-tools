/** The commands, and the flags that each takes. */
const COMMANDS = {
  install: {
    text: "Set it up on this machine, or repair it. Shows a plan and asks first.",
    flags: ["yes", "dry-run", "use-existing", "json"],
  },
  status: {
    text: "What works, what doesn't, and what to do about it.",
    flags: ["json"],
  },
  upgrade: {
    text: "Bring it to the newest release, and restart its service with that.",
    flags: ["json"],
  },
  logs: {
    text: "The last lines that its service wrote.",
    flags: ["follow", "json"],
  },
  uninstall: {
    text: "Take away what install made, and nothing else. Asks first.",
    flags: ["yes", "json"],
  },
} as const;

type Command = keyof typeof COMMANDS;

const FLAG_TEXTS = {
  yes: "Go on without asking. Needed when no person is there to answer.",
  "dry-run": "Stop after the plan.",
  "use-existing":
    "Use what was set up by hand as it is, and add what's missing.",
  follow: "Go on showing new lines.",
  json: "Print a line of JSON for each thing, instead of text.",
} as const;

type Flag = keyof typeof FLAG_TEXTS;

export const NAMES = Object.keys(COMMANDS) as Command[];
export const FLAGS: { readonly [name in Command]: readonly Flag[] } = {
  install: COMMANDS.install.flags,
  status: COMMANDS.status.flags,
  upgrade: COMMANDS.upgrade.flags,
  logs: COMMANDS.logs.flags,
  uninstall: COMMANDS.uninstall.flags,
};
export const textOf = (name: Command) => COMMANDS[name].text;

export const isCommand = (name: string): name is Command =>
  Object.hasOwn(COMMANDS, name);

export function usage(name?: Command): string {
  if (!name) {
    return [
      "Usage: agent-tools home-connection <command>\n",
      "Home Connection lets the hosted app reach your devices at home, through this machine.\n",
      ...NAMES.map((each) => `  ${each}\n      ${COMMANDS[each].text}`),
      "\nFor a command's flags: agent-tools home-connection <command> --help",
    ].join("\n");
  }
  const flags = FLAGS[name];
  return [
    `Usage: agent-tools home-connection ${name} ${flags.map((flag) => `[--${flag}]`).join(" ")}\n`,
    COMMANDS[name].text,
    "\nFlags:",
    ...flags.map((flag) => `  --${flag}\n      ${FLAG_TEXTS[flag]}`),
    "\nExit codes: 0 it works, 1 it doesn't or nothing was changed, 2 the owner has to go on at the website.",
  ].join("\n");
}
