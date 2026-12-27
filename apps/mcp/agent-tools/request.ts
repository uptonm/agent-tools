import { defineTool, isUnnamedName, ToolError } from "@agent-tools/internal";
import {
  accessInput,
  REQUEST_ACCESS,
  requestedChange,
} from "../access/requested";
import { findTool } from "../calls/run-tool";
import { findAgentWithName } from "../db/agents";
import { titleOf } from "../services/words";

const refused = () =>
  new ToolError(
    "not_allowed",
    "Only an active, named agent can request its own access.",
  );

export const requestAccess = defineTool({
  name: REQUEST_ACCESS,
  title: "Request ongoing access to a tool",
  description:
    "Ask the owner for ongoing access to one tool for yourself. Use the exact tool name from self_list_tools. Request ask to seek approval for each use, or allow for ongoing use where permitted. Requires confirm: true. Nothing runs or changes until the owner grants access. Use get_approval_result for the decision.",
  startsOff: true,
  mostIs: "ask",
  effect: "destructive",
  careful: "Grants ongoing access",
  input: accessInput,
  privateInputs: ["reason"],
  action: ({ tool, access }) =>
    `request ongoing ${access === "ask" ? "Ask" : "Allow"} access to ${tool}`,
  async preview(input, { userId, calledBy }) {
    if (!calledBy || !("agentId" in calledBy)) throw refused();
    const [agent, target] = await Promise.all([
      findAgentWithName(userId, calledBy.agentId),
      findTool(userId, input.tool),
    ]);
    if (
      !agent ||
      agent.isWaiting ||
      agent.isPaused ||
      isUnnamedName(agent.name)
    )
      throw refused();
    const change = target && requestedChange(agent.permissions, target, input);
    if (!target || !change)
      throw new ToolError(
        "invalid_input",
        "Choose one available tool and a higher permitted access level.",
      );
    const { tool, toolbox } = target;
    const risk =
      tool.effect === "read"
        ? "readsShow" in toolbox
          ? toolbox.readsShow
          : undefined
        : "writesChange" in toolbox
          ? toolbox.writesChange
          : undefined;
    return [
      `${toolbox.label} · ${tool.title ?? titleOf(toolbox.service, tool.name)} (${tool.name})`,
      `${change.from} → ${change.to} until revoked.`,
      tool.fromApi && `API version ${tool.fromApi.since}`,
      tool.careful,
      risk,
      tool.onCallingMachine && "Runs on the calling machine.",
      tool.apiDetails?.missing.length &&
        "The service also requires additional permissions.",
      "This changes only this agent’s access. It does not run the tool or connect a service.",
    ]
      .filter(Boolean)
      .join("\n");
  },
  // Approval commits the change atomically with starting the request.
  // Replaying this function cannot grant or re-grant permission.
  async run({ tool, access }, { calledBy, approvedConnection }) {
    if (!calledBy || !("agentId" in calledBy) || !approvedConnection)
      throw refused();
    return { tool, access, granted: true };
  },
});
