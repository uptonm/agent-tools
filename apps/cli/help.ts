import type { CatalogTool } from "@agent-tools/internal";
import { flagsOf, usageOf } from "./args";
import { NAMES as HOME_CONNECTION } from "./home-connection/help";

/** `linear_list_my_issues` becomes `linear` and `list-my-issues`. */
export function commandOf(tool: CatalogTool): {
  service: string;
  action: string;
} {
  const [service = "", ...action] = tool.name.split("_");
  return { service, action: action.join("-") };
}

/** The commands that aren't tools, and the flag that some take. */
export const COMMANDS: {
  name: string;
  /** What else to type. */
  usage?: string;
  flag?: string;
  text: string;
}[] = [
  {
    name: "agent",
    usage: "add <name> [--machine <name>] [--app <address>] [--no-settings]",
    flag: "machine",
    text: "Ask the owner to let in an agent that runs here, with a sign-in of its own.",
  },
  {
    name: "answer",
    usage: "<request>",
    text: "Get the answer of a call that the owner had to approve first.",
  },
  {
    name: "login",
    usage: "[--app <address>]",
    flag: "app",
    text: "Sign this machine in. Its owner says on the page what the sign-in counts as.",
  },
  {
    name: "completion",
    usage: "<bash|zsh|fish>",
    text: "Print what makes the tab key complete commands in that shell.",
  },
  {
    name: "home-connection",
    usage: `<${HOME_CONNECTION.join("|")}>`,
    text: "Set up the machine at home that local tools run on, and look after it.",
  },
  {
    name: "serve",
    usage: "[--port <number>]",
    flag: "port",
    text: "Run the local tools of the hosted app, as its Home Connection.",
  },
  {
    name: "skill",
    text: "Tell the coding agents on this machine that this CLI exists.",
  },
  { name: "status", text: "Check that each connector's saved keys work." },
  { name: "upgrade", text: "Replace this CLI with the newest release." },
  {
    name: "version",
    text: "Say which release this is, and whether there is a newer one.",
  },
  { name: "who", text: "Say who a call from here is from." },
];

const rows = (entries: [string, string][]) =>
  entries.map(([name, text]) => `  ${name}\n      ${text}`);

/** The commands and the services. Not the tools: there are hundreds. */
export function overview(tools: CatalogTool[]): string {
  const counts = new Map<string, number>();
  for (const tool of tools) {
    const { service } = commandOf(tool);
    counts.set(service, (counts.get(service) ?? 0) + 1);
  }
  return [
    "Usage: agent-tools <command>, or agent-tools <service> <tool> [flags]\n",
    "Commands:",
    ...rows(
      COMMANDS.map(({ name, usage, text }) => [
        usage ? `${name} ${usage}` : name,
        text,
      ]),
    ),
    "\nServices:",
    ...[...counts].map(
      ([service, count]) =>
        `  ${service} (${count} ${count === 1 ? "tool" : "tools"})`,
    ),
    "\nFor a service's tools: agent-tools <service> --help",
    "For a tool's flags: agent-tools <service> <tool> --help",
    "An agent says its name before the command: agent-tools --as <name> ...",
  ].join("\n");
}

/** One service's tools, without their flags. */
export function serviceHelp(service: string, tools: CatalogTool[]): string {
  return [
    `Usage: agent-tools ${service} <tool> [flags]\n`,
    ...rows(tools.map((tool) => [commandOf(tool).action, tool.description])),
    `\nFor a tool's flags: agent-tools ${service} <tool> --help`,
  ].join("\n");
}

/** Everything about one tool. */
export function toolHelp(tool: CatalogTool): string {
  const { service, action } = commandOf(tool);
  const flags = flagsOf(tool);
  return [
    `Usage: ${["agent-tools", service, action, ...flags.map(usageOf)].join(" ")}\n`,
    tool.description,
    ...(flags.length > 0 ? ["\nFlags:"] : []),
    ...flags.map(
      ({ flag, description }) =>
        `  --${flag}${description ? `\n      ${description}` : ""}`,
    ),
    "\nA flag set to - takes its text from what you pipe in.",
  ].join("\n");
}
