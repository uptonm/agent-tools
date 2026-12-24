import type { Tool } from "@agent-tools/internal";
import { countMessagesTool } from "./count-messages";
import { createDraftTool } from "./create-draft";
import { createFilterTool, deleteFilterTool, listFiltersTool } from "./filters";
import { forwardTool } from "./forward";
import { getDraftTool } from "./get-draft";
import { getMessageTool } from "./get-message";
import { getProfileTool } from "./get-profile";
import { getThreadTool } from "./get-thread";
import {
  createLabelTool,
  deleteLabelTool,
  getLabelTool,
  listLabelsTool,
} from "./labels";
import { listDraftsTool } from "./list-drafts";
import { listMessagesTool } from "./list-messages";
import { listThreadsTool } from "./list-threads";
import { modifyMessagesTool } from "./modify-messages";
import { replyTool } from "./reply";
import { sendDraftTool } from "./send-draft";
import { sendMessageTool } from "./send-message";
import { trashMessagesTool } from "./trash-messages";
import { untrashMessagesTool } from "./untrash-messages";
import { updateDraftTool } from "./update-draft";

export const gmailTools: readonly Tool[] = [
  ...listMessagesTool,
  ...getMessageTool,
  ...countMessagesTool,
  ...modifyMessagesTool,
  ...trashMessagesTool,
  ...untrashMessagesTool,
  ...listThreadsTool,
  ...getThreadTool,
  ...listDraftsTool,
  ...getDraftTool,
  ...listLabelsTool,
  ...getLabelTool,
  ...createLabelTool,
  ...deleteLabelTool,
  ...listFiltersTool,
  ...createFilterTool,
  ...deleteFilterTool,
  ...getProfileTool,
];

/** For writing and sending. A part of its own, so sorting mail can have another level. */
export const gmailWriteTools: readonly Tool[] = [
  createDraftTool,
  updateDraftTool,
  sendDraftTool,
  sendMessageTool,
  replyTool,
  forwardTool,
];
