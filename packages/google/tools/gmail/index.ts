import type { Tool } from "@agent-tools/internal";
import { countMessagesTool } from "./count-messages";
import { createFilterTool, deleteFilterTool, listFiltersTool } from "./filters";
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
import { trashMessagesTool } from "./trash-messages";
import { untrashMessagesTool } from "./untrash-messages";

export const gmailTools: readonly Tool[] = [
  listMessagesTool,
  getMessageTool,
  countMessagesTool,
  modifyMessagesTool,
  trashMessagesTool,
  untrashMessagesTool,
  listThreadsTool,
  getThreadTool,
  listDraftsTool,
  getDraftTool,
  listLabelsTool,
  getLabelTool,
  createLabelTool,
  deleteLabelTool,
  listFiltersTool,
  createFilterTool,
  deleteFilterTool,
  getProfileTool,
];
