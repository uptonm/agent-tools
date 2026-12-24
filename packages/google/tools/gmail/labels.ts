import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import {
  createLabel,
  deleteLabel,
  getLabel,
  listLabels,
} from "../../operations/gmail/labels";
import {
  createLabel as createLabelThroughServers,
  listLabels as listLabelsThroughServers,
} from "../../servers/mail-settings";
import { text } from "../inputs";

const id = text().describe("The label's ID, such as INBOX or Label_5.");

export const listLabelsTool = defineGoogleTool("gmail", {
  name: "google_gmail_list_labels",
  description: "List all Gmail labels with their IDs, both Gmail's and mine.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, client) => listLabels(client),
  throughServers: {
    run: async (_, servers) => ({
      labels: await listLabelsThroughServers(servers),
    }),
  },
});

export const getLabelTool = defineGoogleTool("gmail", {
  name: "google_gmail_get_label",
  description:
    "Get one Gmail label, with how many messages and conversations it has and how many are unread.",
  effect: "read",
  input: z.strictObject({ id }),
  run: ({ id }, client) => getLabel(client, id),
  throughServers: {
    async run({ id }, servers) {
      const labels = await listLabelsThroughServers(servers);
      const label = labels.find((each) => each.id === id);
      if (label) return label;
      throw new ToolError("not_found", "No label has that ID.");
    },
  },
});

export const createLabelTool = defineGoogleTool("gmail", {
  name: "google_gmail_create_label",
  description:
    "Create a Gmail label. Returns its ID, which adding it to messages takes. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    name: text().describe("A / nests it: Triage/Receipts."),
  }),
  action: ({ name }) => `create label ${name}`,
  run: ({ name }, client) => createLabel(client, name),
  throughServers: {
    run: ({ name }, servers) => createLabelThroughServers(servers, name),
  },
});

export const deleteLabelTool = defineGoogleTool("gmail", {
  name: "google_gmail_delete_label",
  description:
    "Delete one of my Gmail labels for good, and take it off every message. The messages stay. Needs confirm: true.",
  effect: "destructive",
  careful: "Can't be undone",
  input: z.strictObject({ id }),
  action: ({ id }) => `delete label ${id}`,
  async run({ id }, client) {
    await deleteLabel(client, id);
    return { deleted: true, id };
  },
  throughServers: undefined,
});
