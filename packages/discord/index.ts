import type { Connector } from "@agent-tools/internal";
import { connect } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { getMessagesTool } from "./tools/get-messages";
import { listChannelsTool } from "./tools/list-channels";
import { sendMessageTool } from "./tools/send-message";

export const discord: Connector = {
  service: "discord",
  label: "Discord",
  about: "channels and messages",
  cardText: "Read and post in your server.",
  group: "work",
  abilities: {
    look: ["Read channels and messages"],
    change: ["Send messages"],
  },
  runsOn: "hosted",
  access: "ask",
  fields: {},
  connection,
  tools: [listChannelsTool, getMessagesTool, sendMessageTool],
  status: async (context) => checkStatus(await connect(context)),
};
