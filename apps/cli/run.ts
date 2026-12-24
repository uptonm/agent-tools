import { type CatalogTool, ToolError } from "@agent-tools/internal";
import { parseFlags } from "./args";
import { complete, completion } from "./completion";
import { fileBytes, saveFile } from "./files";
import { commandOf, overview, serviceHelp, toolHelp } from "./help";
import { callTool, getConnectorStatuses } from "./hosted-app";
import { login } from "./login";
import { callMachineTool, machineCatalog } from "./machine-tools";
import { askPerson } from "./question";
import { fetchCatalog } from "./saved-catalog";
import { readLogin, type SavedLogin, SIGNED_OUT } from "./saved-login";
import { skill } from "./skill";
import { upgrade } from "./upgrade";
import { version } from "./version";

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

/** What to print when no tool is run. A service or tool that doesn't exist is an error. */
function helpFor(
  tools: CatalogTool[],
  service: string | undefined,
  action: string | undefined,
): string {
  if (!service || service === "--help") return overview(tools);
  const ofService = tools.filter((tool) => commandOf(tool).service === service);
  if (ofService.length === 0) {
    throw new ToolError(
      "invalid_input",
      `There's no ${service}.\n\n${overview(tools)}`,
    );
  }
  const text = serviceHelp(service, ofService);
  if (!action || action === "--help") return text;
  throw new ToolError(
    "invalid_input",
    `There's no ${service} ${action}.\n\n${text}`,
  );
}

/** Prints the result of a command. Throws a ToolError when it fails. */
export async function run(argv: string[]): Promise<void> {
  const [service, action, ...flags] = argv;
  if (service === "login") return login(argv.slice(1));
  if (service === "serve") {
    // Loaded only here: it holds every connector for the devices at home, and doubles the time to start.
    const { serve } = await import("./serve");
    return serve(argv.slice(1));
  }
  if (service === "home-connection") {
    const { homeConnection } = await import("./home-connection");
    return homeConnection(argv.slice(1));
  }
  if (service === "completion") return completion(argv.slice(1));
  if (service === "complete") return complete(argv.slice(1));
  if (service === "skill") return skill(argv.slice(1));
  if (service === "upgrade") return upgrade();
  if (service === "version" || service === "--version") return version();

  const find = (tools: CatalogTool[]) =>
    tools.find((tool) => {
      const command = commandOf(tool);
      return command.service === service && command.action === action;
    });
  const wantsHelp = flags.includes("--help");

  const machineTool = find(machineCatalog);
  if (machineTool) {
    if (wantsHelp) return console.log(toolHelp(machineTool));
    const { name } = machineTool;
    return runTool(machineTool, flags, (input) => callMachineTool(name, input));
  }

  const saved = await readLogin();
  if (service === "status" && saved) return status(saved);
  const isMachineService = machineCatalog.some(
    (tool) => commandOf(tool).service === service,
  );
  const isOverview = !service || service === "--help";
  if (!saved && !isMachineService && !isOverview) {
    throw new ToolError("signed_out", SIGNED_OUT);
  }

  const catalog = saved && !isMachineService ? await fetchCatalog(saved) : [];
  const tool = find(catalog);
  if (!saved || !tool) {
    return console.log(
      helpFor([...machineCatalog, ...catalog], service, action),
    );
  }
  if (wantsHelp) return console.log(toolHelp(tool));
  return runTool(tool, flags, (input) =>
    callTool(saved, tool.name, input, askPerson),
  );
}
