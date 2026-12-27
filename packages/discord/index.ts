import type { Connector } from "@agent-tools/internal";
import { connect } from "./connect";
import { connection } from "./connection";
import { checkStatus, inspectPermissions } from "./operations/status";
import { addReactionTool } from "./tools/add-reaction";
import { createChannelTool } from "./tools/create-channel";
import { createThreadTool } from "./tools/create-thread";
import { deleteMessageTool } from "./tools/delete-message";
import { editMessageTool } from "./tools/edit-message";
import { getMessagesTool } from "./tools/get-messages";
import { listChannelsTool } from "./tools/list-channels";
import { listEmojisTool } from "./tools/list-emojis";
import { listPinsTool } from "./tools/list-pins";
import { listThreadsTool } from "./tools/list-threads";
import { pinMessageTool } from "./tools/pin-message";
import { removeReactionTool } from "./tools/remove-reaction";
import { replyToMessageTool } from "./tools/reply-to-message";
import { sendFileTool } from "./tools/send-file";
import { sendMessageTool } from "./tools/send-message";
import { unpinMessageTool } from "./tools/unpin-message";
import { updateChannelTool } from "./tools/update-channel";
import { updateThreadTool } from "./tools/update-thread";

export const discord: Connector = {
  service: "discord",
  label: "Discord",
  about: "channels, threads and messages",
  cardText: "Read and post in your server.",
  group: "work",
  abilities: {
    look: ["Read channels, threads and messages"],
    change: [
      "Send messages, answers and files",
      "Edit and delete its own messages",
      "React to messages and pin them",
      "Start threads, make and rename channels",
    ],
  },
  runsOn: "hosted",
  access: "ask",
  fields: {},
  connection,
  api: () => import("./api"),
  tools: [
    listChannelsTool,
    listThreadsTool,
    getMessagesTool,
    listPinsTool,
    listEmojisTool,
    sendMessageTool,
    replyToMessageTool,
    sendFileTool,
    editMessageTool,
    deleteMessageTool,
    addReactionTool,
    removeReactionTool,
    pinMessageTool,
    unpinMessageTool,
    createThreadTool,
    updateThreadTool,
    createChannelTool,
    updateChannelTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
  inspect: async (context) => inspectPermissions(await connect(context)),
};
