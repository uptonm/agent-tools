import { type CatalogTool, ToolError } from "@agent-tools/internal";
import { agent } from "./agent";
import { isAgentToken } from "./agent-token";
import { callFromSearch, findFromCli } from "./api-tools";
import { answer, waitForApproval } from "./approval";
import { parseFlags, readFlags } from "./args";
import { complete, completion } from "./completion";
import { printToolOutput, readPiped } from "./files";
import {
  commandHelp,
  commandOf,
  overview,
  serviceHelp,
  toolHelp,
} from "./help";
import { callTool, getConnectorStatuses, getWho } from "./hosted-app";
import { login } from "./login";
import {
  agentMachineTool,
  callAgentMachineTool,
  callMachineTool,
  machineCatalog,
} from "./machine-tools";
import { namedAgent, refuseLateName, takeNamedAgent } from "./named-agent";
import { askPerson } from "./question";
import { fetchCatalog } from "./saved-catalog";
import { readLogin, type SavedLogin, signedOut } from "./saved-login";
import { skill } from "./skill";
import { upgrade } from "./upgrade";
import { version } from "./version";
import { who } from "./who";

async function status(saved: SavedLogin): Promise<void> {
  const statuses = await getConnectorStatuses(saved);
  console.log(JSON.stringify(statuses, null, 2));
  // A connector that nobody set up has no keys to check.
  const isBroken = statuses.some(
    ({ status, availability, githubCredentials }) =>
      (!status.ok && status.error.code !== "missing_key") ||
      (availability === "partial" &&
        githubCredentials?.some(({ state }) => state === "blocked")),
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
  if (!tool.returnsFile) return printToolOutput(false, await call(values));
  const { out, stdout, ...input } = values;
  return printToolOutput(true, await call(input), { out, stdout });
}

/** `agent-tools answer <request>`: what became of a call that the owner had to approve first. */
async function answerLater(argv: string[]): Promise<void> {
  const saved = await readLogin();
  if (!saved) throw new ToolError("signed_out", signedOut());
  return answer(saved, argv, async (name, { output, returnsFile }, to) => {
    const hasFile =
      returnsFile ??
      (await fetchCatalog(saved)).find((tool) => tool.name === name)
        ?.returnsFile;
    return printToolOutput(hasFile, output, to);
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
  const [service, action, ...flags] = argv;
  const args = argv.slice(1);
  // The completion protocol receives the literal words of a command being typed.
  if (service !== "complete") refuseLateName(argv);
  const command = service === "--version" ? "version" : service;
  if (command && args.includes("--help")) {
    const help = commandHelp(command, action);
    if (help) return console.log(help);
  }
  // An invalid agent name must never let a call fall through to the owner's sign-in.
  namedAgent();
  if (service === "login") return login(args);
  if (service === "agent") return agent(args);
  if (service === "who") {
    readFlags(args, {});
    return who();
  }
  if (service === "find-tools") return findFromCli(args);
  if (service === "call-tool") return callFromSearch(args);
  if (service === "answer") return answerLater(args);
  if (service === "serve") {
    // Loaded only here: it holds every connector for the devices at home, and doubles the time to start.
    const { serve } = await import("./serve");
    return serve(args);
  }
  if (service === "home-connection") {
    const { homeConnection } = await import("./home-connection");
    return homeConnection(args);
  }
  if (service === "completion") return completion(args);
  if (service === "complete") return complete(args);
  if (service === "skill") return skill(args);
  if (command === "upgrade" || command === "version") {
    readFlags(args, {});
    return command === "upgrade" ? upgrade() : version();
  }
  if (command === "status") readFlags(args, {});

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

  // Old local commands stay available even when the hosted app is unreachable.
  const catalog = saved
    ? await fetchCatalog(saved).catch((error) => {
        if (isMachineService && (!action || action === "--help")) return [];
        throw error;
      })
    : [];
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
  const local = agentMachineTool(tool.name);
  if (wantsHelp) return console.log(toolHelp(tool));
  if (local) {
    return runTool(tool, flags, (input) =>
      callAgentMachineTool(saved, local, input),
    );
  }
  return runTool(tool, flags, async (input) => {
    const { output } = await callTool(
      saved,
      tool.name,
      input,
      askPerson,
      (request, run) =>
        waitForApproval(saved, request, undefined, undefined, run),
    );
    return output;
  });
}
