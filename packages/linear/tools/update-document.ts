import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { planDocumentUpdate } from "../operations/documents";
import { documentRef, hasChanges, text } from "./inputs";

export const updateDocumentTool = definePreviewedTool({
  name: "linear_update_document",
  description:
    "Replace the title or the whole text of a Linear document. Linear keeps the earlier versions in the document's history. Without confirm: true, it shows both as they are and as they would be.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      document: documentRef,
      title: text().optional().describe("The new title."),
      content: text().optional().describe("The whole new text, in Markdown."),
    })
    .refine(
      hasChanges("document"),
      "Nothing to change. Send a title or content.",
    ),
  privateInputs: ["content"],
  action: ({ document }) => `update document "${document}"`,
  ...planned(planDocumentUpdate),
});
