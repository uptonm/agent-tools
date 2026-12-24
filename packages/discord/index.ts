import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { checkStatus } from "./operations/status";
import { getMessagesTool } from "./tools/get-messages";
import { listChannelsTool } from "./tools/list-channels";
import { sendMessageTool } from "./tools/send-message";

export const discord: Connector = {
  service: "discord",
  label: "Discord",
  runsOn: "hosted",
  fields,
  tools: [listChannelsTool, getMessagesTool, sendMessageTool],
  status: async (context) => checkStatus(await connect(context)),
};
