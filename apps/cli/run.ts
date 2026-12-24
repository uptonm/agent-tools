import { type CatalogTool, ToolError } from "@agent-tools/internal";
import { flagsOf, parseFlags, usageOf } from "./args";
import { fileBytes, saveFile } from "./files";
import { callTool, getCatalog, getConnectorStatuses } from "./hosted-app";
import { login } from "./login";
import { callMachineTool, machineCatalog } from "./machine-tools";
import { readLogin, type SavedLogin, SIGNED_OUT } from "./saved-login";
import { serve } from "./serve";
import { upgrade } from "./upgrade";
import { version } from "./version";

/** `linear_list_my_issues` becomes `linear list-my-issues`. */
function commandOf(tool: CatalogTool): string {
  const [service, ...action] = tool.name.split("_");
  return `${service} ${action.join("-")}`;
}

function help(catalog: CatalogTool[]): string {
  const commands = [...machineCatalog, ...catalog].map((tool) => {
    const usage = [commandOf(tool), ...flagsOf(tool).map(usageOf)].join(" ");
    return `  ${usage}\n      ${tool.description}`;
  });
  return [
    "Usage: agent-tools <command> [flags]\n",
    "  login [--app <address>]\n      Sign this machine in.",
    "  serve [--port <number>]\n      Run the local tools of the hosted app, as its Home Connection.",
    "  status\n      Check that each connector's saved keys work.",
    "  upgrade\n      Replace this CLI with the newest release.",
    "  version\n      Say which release this is, and whether there is a newer one.",
    ...commands,
    "\nA flag set to - takes its text from what you pipe in.",
  ].join("\n");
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
  // A connector that nobody set up has no keys to check.
  const isBroken = statuses.some(
    ({ status }) => !status.ok && status.error.code !== "missing_key",
  );
  if (isBroken) process.exitCode = 1;
}

/** Calls a tool with what the flags say, then prints or saves what it returns. */
async function runTool(
  tool: CatalogTool,
  flags: string[],
  call: (input: Record<string, unknown>) => Promise<unknown>,
): Promise<void> {
  const values = await parseFlags(tool, flags, readPiped);
  if (!tool.returnsFile) {
    return console.log(JSON.stringify(await call(values), null, 2));
  }
  const { out, stdout, ...input } = values;
  const output = await call(input);
  if (stdout) return void (await Bun.write(Bun.stdout, fileBytes(output)));
  const file = await saveFile(output, out?.toString());
  console.log(JSON.stringify(file, null, 2));
}

/** Prints the result of a command. Throws a ToolError when it fails. */
export async function run(argv: string[]): Promise<void> {
  const [service, action, ...flags] = argv;
  if (service === "login") return login(argv.slice(1));
  if (service === "serve") return serve(argv.slice(1));
  if (service === "upgrade") return upgrade();
  if (service === "version" || service === "--version") return version();

  const isAsked = (tool: CatalogTool) =>
    commandOf(tool) === `${service} ${action}`;
  const machineTool = machineCatalog.find(isAsked);
  if (machineTool) {
    const { name } = machineTool;
    return runTool(machineTool, flags, (input) => callMachineTool(name, input));
  }

  const saved = await readLogin();
  const wantsHelp = service === undefined || service === "--help";
  if (!saved) {
    if (wantsHelp) return console.log(help([]));
    throw new ToolError("signed_out", SIGNED_OUT);
  }

  if (service === "status") return status(saved);

  const catalog = await getCatalog(saved);
  if (wantsHelp) return console.log(help(catalog));

  const tool = catalog.find(isAsked);
  if (!tool) {
    throw new ToolError(
      "invalid_input",
      `No such command.\n\n${help(catalog)}`,
    );
  }
  return runTool(tool, flags, (input) => callTool(saved, tool.name, input));
}
