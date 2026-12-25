import { type CatalogTool, ToolError } from "@agent-tools/internal";
import { agent } from "./agent";
import { isAgentToken } from "./agent-token";
import { answer, waitForApproval } from "./approval";
import { parseFlags } from "./args";
import { complete, completion } from "./completion";
import { fileBytes, saveFile } from "./files";
import { commandOf, overview, serviceHelp, toolHelp } from "./help";
import { callTool, getConnectorStatuses, getWho } from "./hosted-app";
import { login } from "./login";
import { callMachineTool, machineCatalog } from "./machine-tools";
import { namedAgent, refuseLateName, takeNamedAgent } from "./named-agent";
import { askPerson } from "./question";
import { fetchCatalog } from "./saved-catalog";
import { readLogin, type SavedLogin, signedOut } from "./saved-login";
import { skill } from "./skill";
import { upgrade } from "./upgrade";
import { version } from "./version";
import { who } from "./who";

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

/** Prints what a tool returned. A file is saved, or printed alone. */
async function print(
  tool: Pick<CatalogTool, "returnsFile"> | undefined,
  output: unknown,
  { out, stdout }: { out?: unknown; stdout?: unknown } = {},
): Promise<void> {
  if (!tool?.returnsFile) return console.log(JSON.stringify(output, null, 2));
  if (stdout) return void (await Bun.write(Bun.stdout, fileBytes(output)));
  const file = await saveFile(output, out?.toString());
  console.log(JSON.stringify(file, null, 2));
}

/** Calls a tool with what the flags say, then prints or saves what it returns. */
async function runTool(
  tool: CatalogTool,
  flags: string[],
  call: (input: Record<string, unknown>) => Promise<unknown>,
): Promise<void> {
  const values = await parseFlags(tool, flags, readPiped);
  if (!tool.returnsFile) return print(tool, await call(values));
  const { out, stdout, ...input } = values;
  return print(tool, await call(input), { out, stdout });
}

/** `agent-tools answer <request>`: what became of a call that the owner had to approve first. */
async function answerLater(argv: string[]): Promise<void> {
  const saved = await readLogin();
  if (!saved) throw new ToolError("signed_out", signedOut());
  return answer(saved, argv, async (name, output, to) => {
    const tools = await fetchCatalog(saved);
    return print(
      tools.find((tool) => tool.name === name),
      output,
      to,
    );
  });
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

/**
 * For a command that isn't there, on a machine whose own sign-in counts as
 * "Unnamed": the tool may exist and be off for it. The person who sits there
 * may be its owner, so this names the page where they change it. Nothing gets
 * past what's off, and nothing here says "this is me".
 */
async function withUnnamedsPage(
  error: unknown,
  saved: SavedLogin | undefined,
  command: string,
): Promise<unknown> {
  const isMissing =
    error instanceof ToolError && error.code === "invalid_input";
  if (!isMissing || !saved || isAgentToken(saved.token)) return error;
  const who = await getWho(saved).catch(() => undefined);
  if (who?.is !== "agent" || !who.unnamed) return error;
  const [first = "", ...rest] = error.message.split("\n");
  const why = [
    first,
    `The sign-in on ${who.machine} counts as Unnamed, not as its owner, and only has the tools that Unnamed may use there.`,
    `If ${command} is a tool that's off for it, the owner turns it on at ${who.page ?? `${saved.app}/agents`}`,
  ];
  return new ToolError("invalid_input", [...why, ...rest].join("\n"));
}

/** Prints the result of a command. Throws a ToolError when it fails. */
export async function run(given: string[]): Promise<void> {
  // First of all: from here on, a call that names an agent only ever gets that agent's own sign-in.
  const argv = takeNamedAgent(given);
  // A name that's set but can't be one ends every command here, also one that needs no sign-in.
  namedAgent();
  const [service, action, ...flags] = argv;
  // Not `complete`: it gets the words of a command that's half typed, and sends nothing as anybody.
  if (service !== "complete") refuseLateName(argv);
  if (service === "login") return login(argv.slice(1));
  if (service === "agent") return agent(argv.slice(1));
  if (service === "who") return who();
  if (service === "answer") return answerLater(argv.slice(1));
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

  const isMachineService = machineCatalog.some(
    (tool) => commandOf(tool).service === service,
  );
  const isOverview = !service || service === "--help";
  // What needs no sign-in works for an agent that has none, as for a machine that's signed out.
  const saved = await readLogin().catch((error) => {
    const hasNone = error instanceof ToolError && error.code === "signed_out";
    if (hasNone && (isMachineService || isOverview)) return undefined;
    throw error;
  });
  if (service === "status" && saved) return status(saved);
  if (!saved && !isMachineService && !isOverview) {
    throw new ToolError("signed_out", signedOut());
  }

  const catalog = saved && !isMachineService ? await fetchCatalog(saved) : [];
  const tool = find(catalog);
  if (!saved || !tool) {
    let help: string;
    try {
      help = helpFor([...machineCatalog, ...catalog], service, action);
    } catch (error) {
      const command = [service, action].filter(Boolean).join(" ");
      throw await withUnnamedsPage(error, saved, command);
    }
    return console.log(help);
  }
  if (wantsHelp) return console.log(toolHelp(tool));
  return runTool(tool, flags, (input) =>
    callTool(saved, tool.name, input, askPerson, (request) =>
      waitForApproval(saved, request),
    ),
  );
}
