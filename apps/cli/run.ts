import { type CatalogTool, ToolError } from "@agent-tools/internal";
import { flagsOf, parseFlags } from "./args";
import { callTool, getCatalog } from "./hosted-app";
import { login } from "./login";
import { readLogin, SIGNED_OUT } from "./saved-login";

/** `linear_list_my_issues` becomes `linear list-my-issues`. */
function commandOf(tool: CatalogTool): string {
  const [service, ...action] = tool.name.split("_");
  return `${service} ${action.join("-")}`;
}

function help(catalog: CatalogTool[]): string {
  const commands = catalog.map((tool) => {
    const flags = flagsOf(tool).map(
      ({ name, type }) => ` [--${name} <${type}>]`,
    );
    return `  ${commandOf(tool)}${flags.join("")}\n      ${tool.description}`;
  });
  return [
    "Usage: agent-tools <command> [flags]\n",
    "  login [--app <address>]\n      Sign this machine in.",
    ...commands,
  ].join("\n");
}

/** Prints the result of a command. Throws a ToolError when it fails. */
export async function run(argv: string[]): Promise<void> {
  const [service, action, ...flags] = argv;
  if (service === "login") return login(argv.slice(1));

  const saved = await readLogin();
  const wantsHelp = service === undefined || service === "--help";
  if (!saved) {
    if (wantsHelp) return console.log(help([]));
    throw new ToolError("signed_out", SIGNED_OUT);
  }

  const catalog = await getCatalog(saved);
  if (wantsHelp) return console.log(help(catalog));

  const tool = catalog.find(
    (each) => commandOf(each) === `${service} ${action}`,
  );
  if (!tool) {
    throw new ToolError(
      "invalid_input",
      `No such command.\n\n${help(catalog)}`,
    );
  }
  const result = await callTool(saved, tool.name, parseFlags(tool, flags));
  if (!result.ok) throw new ToolError(result.error.code, result.error.message);
  console.log(JSON.stringify(result.output, null, 2));
}
