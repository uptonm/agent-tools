import type { Tool } from "@agent-tools/internal";
import { hasApiSetting, loadApi } from "../access/api-catalog";
import { mayCall } from "../access/may-call";
import type { Caller } from "../auth/caller";
import {
  type AnyToolbox,
  isOwn,
  machineToolboxes,
  ownToolboxes,
} from "../toolboxes";
import { connectedConnectors } from "./connected";
import {
  appCredential,
  credentialFor,
  notificationsCredential,
} from "./github-credentials";
import { offeredToolboxes } from "./run-tool";

const ASKS_FIRST = "The owner has to approve each call before it runs.";

/** The tool as this caller sees it, or nothing when it may not call it. */
function show(caller: Caller, toolbox: AnyToolbox, tool: Tool): Tool[] {
  const verdict = mayCall(caller, toolbox, tool);
  if (verdict === "refuse") return [];
  const described =
    toolbox.service === "github"
      ? {
          ...tool,
          access: verdict === "run" ? ("allow" as const) : ("ask" as const),
        }
      : tool;
  if (verdict === "run") return [described];
  return [{ ...described, description: `${tool.description} ${ASKS_FIRST}` }];
}

/** The parts of Agent Tools itself are always there. Nothing has to be connected for them. */
const connectedToolboxes = async (
  userId: string,
  withMachineTools: boolean,
): Promise<readonly AnyToolbox[]> => [
  ...(await connectedConnectors(userId)),
  ...ownToolboxes,
  ...(withMachineTools ? machineToolboxes : []),
];

/** The tools from a service's API that this agent may call. They're only loaded when a setting could give it one. */
async function apiToolsFor(caller: Caller, toolbox: AnyToolbox) {
  if (
    isOwn(toolbox) ||
    caller.kind !== "agent" ||
    caller.isWaiting ||
    !hasApiSetting(toolbox.service, caller.permissions)
  ) {
    return [];
  }
  const api = await loadApi(toolbox);
  return api?.tools.flatMap((tool) => show(caller, api.toolbox, tool)) ?? [];
}

/**
 * The tools that a caller's list has, for MCP and the CLI alike. The owner's
 * own sign-in gets every handmade tool. An agent only gets what it may call,
 * of services that are connected. Services without any are left out.
 */
export async function toolboxesFor(
  caller: Caller,
  includeApi = false,
  via: "mcp" | "cli" = "mcp",
): Promise<AnyToolbox[]> {
  const isMachine = caller.kind === "machine";
  const boxesForCaller = isMachine
    ? await offeredToolboxes(caller.userId)
    : await connectedToolboxes(
        caller.userId,
        via === "cli" && !!caller.machine && !caller.isPaused,
      );
  const boxes = await Promise.all(
    boxesForCaller.map(async (toolbox) => ({
      ...toolbox,
      tools: [
        ...toolbox.tools
          .filter((tool) => !tool.fromApi)
          .flatMap((tool) => show(caller, toolbox, tool)),
        ...(includeApi ? await apiToolsFor(caller, toolbox) : []),
      ],
    })),
  );
  const github = boxes.find(
    ({ service, tools }) => service === "github" && tools.length,
  );
  if (github) {
    const [connected, personal] = await Promise.all([
      isMachine ? connectedConnectors(caller.userId) : boxesForCaller,
      notificationsCredential(caller.userId),
    ]);
    const app = appCredential(
      connected.some(({ service }) => service === "github"),
    );
    github.tools = github.tools.map((tool) => ({
      ...tool,
      githubCredential: credentialFor(tool, app, personal),
    }));
  }
  return boxes.filter(({ tools }) => tools.length > 0);
}
