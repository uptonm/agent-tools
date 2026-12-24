import { type CatalogTool, ToolError } from "@agent-tools/internal";
import { flagsOf, parseFlags, usageOf } from "./args";
import { fileBytes, saveFile } from "./files";
import { callTool, getCatalog, getConnectorStatuses } from "./hosted-app";
import { login } from "./login";
import { readLogin, type SavedLogin, SIGNED_OUT } from "./saved-login";

/** `linear_list_my_issues` becomes `linear list-my-issues`. */
function commandOf(tool: CatalogTool): string {
  const [service, ...action] = tool.name.split("_");
  return `${service} ${action.join("-")}`;
}

function help(catalog: CatalogTool[]): string {
  const commands = catalog.map((tool) => {
    const usage = [commandOf(tool), ...flagsOf(tool).map(usageOf)].join(" ");
    return `  ${usage}\n      ${tool.description}`;
  });
  return [
    "Usage: agent-tools <command> [flags]\n",
    "  login [--app <address>]\n      Sign this machine in.",
    "  status\n      Check that each connector's saved keys work.",
    ...commands,
    "\nA flag set to - takes its text from what you pipe in.",
  ].join("\n");
}

async function callOrThrow(
  login: SavedLogin,
  tool: CatalogTool,
  input: Record<string, unknown>,
): Promise<unknown> {
  const result = await callTool(login, tool.name, input);
  if (!result.ok) throw new ToolError(result.error.code, result.error.message);
  return result.output;
}

/** Text piped into the CLI. */
async function readPiped(): Promise<string> {
  if (process.stdin.isTTY) {
    throw new ToolError("invalid_input", "Pipe the text for - in.");
  }
  return Bun.stdin.text();
}

async function status(saved: SavedLogin): Promise<void> {
  const statuses = await getConnectorStatuses(saved);
  console.log(JSON.stringify(statuses, null, 2));
  if (statuses.some((each) => !each.status.ok)) process.exitCode = 1;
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

  if (service === "status") return status(saved);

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
  const values = await parseFlags(tool, flags, readPiped);
  if (!tool.returnsFile) {
    const output = await callOrThrow(saved, tool, values);
    return console.log(JSON.stringify(output, null, 2));
  }
  const { out, stdout, ...input } = values;
  const output = await callOrThrow(saved, tool, input);
  if (stdout) return void (await Bun.write(Bun.stdout, fileBytes(output)));
  const file = await saveFile(output, out?.toString());
  console.log(JSON.stringify(file, null, 2));
}
