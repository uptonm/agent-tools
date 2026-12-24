import type { HomeBoxConnector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { checkStatus } from "./operations/config";
import { getConfigTool } from "./tools/get-config";
import { triggerAutomationTool } from "./tools/trigger-automation";

export const assistant: HomeBoxConnector = {
  service: "assistant",
  label: "Home Assistant",
  runsOn: "home-box",
  fields,
  tools: [getConfigTool, triggerAutomationTool],
  status: async (context) => checkStatus(await connect(context)),
};
