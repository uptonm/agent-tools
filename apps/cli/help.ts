import type { CatalogTool } from "@agent-tools/internal";
import { flagsOf, usageOf } from "./args";

/** `linear_list_my_issues` becomes `linear` and `list-my-issues`. */
export function commandOf(tool: CatalogTool): {
  service: string;
  action: string;
} {
  const [service = "", ...action] = tool.name.split("_");
  return { service, action: action.join("-") };
}

/** The commands that aren't tools. */
const COMMANDS = {
  "login [--app <address>]": "Sign this machine in.",
  "serve [--port <number>]":
    "Run the local tools of the hosted app, as its Home Connection.",
  skill: "Tell the coding agents on this machine that this CLI exists.",
  status: "Check that each connector's saved keys work.",
  upgrade: "Replace this CLI with the newest release.",
  version: "Say which release this is, and whether there is a newer one.",
};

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
    ...rows(Object.entries(COMMANDS)),
    "\nServices:",
    ...[...counts].map(
      ([service, count]) =>
        `  ${service} (${count} ${count === 1 ? "tool" : "tools"})`,
    ),
    "\nFor a service's tools: agent-tools <service> --help",
    "For a tool's flags: agent-tools <service> <tool> --help",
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
