import { catalog } from "@agent-tools/catalog";
import { type Tool, type ToolContext, ToolError } from "@agent-tools/internal";
import { flagsOf, parseFlags } from "./args";

interface CliResult {
  exitCode: number;
  stdout?: string;
  stderr?: string;
}

/** `linear_list_my_issues` becomes `linear list-my-issues`. */
function commandOf(tool: Tool): [service: string, action: string] {
  const [service = "", ...action] = tool.name.split("_");
  return [service, action.join("-")];
}

function help(): string {
  const commands = catalog.map((tool) => {
    const flags = flagsOf(tool).map(
      ({ name, type }) => ` [--${name} <${type}>]`,
    );
    return `  ${commandOf(tool).join(" ")}${flags.join("")}\n      ${tool.description}`;
  });
  return `Usage: agent-tools <service> <action> [flags]\n\n${commands.join("\n")}`;
}

export async function runCli(
  argv: string[],
  context: ToolContext,
): Promise<CliResult> {
  const [service, action, ...flags] = argv;
  if (service === undefined || service === "--help") {
    return { exitCode: 0, stdout: help() };
  }

  const tool = catalog.find((candidate) => {
    const command = commandOf(candidate);
    return command[0] === service && command[1] === action;
  });
  if (!tool) return { exitCode: 2, stderr: help() };

  try {
    const output = await tool.run(parseFlags(tool, flags), context);
    return { exitCode: 0, stdout: JSON.stringify(output, null, 2) };
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    return { exitCode: 1, stderr: `${error.code}: ${error.message}` };
  }
}
