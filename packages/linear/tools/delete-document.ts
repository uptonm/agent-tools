import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { planDocumentDeletion } from "../operations/documents";
import { documentRef } from "./inputs";

export const deleteDocumentTool = definePreviewedTool({
  name: "linear_delete_document",
  description:
    "Move a Linear document to the trash, with the documents under it. It can be brought back in Linear. Without confirm: true, it shows the document.",
  effect: "destructive",
  careful: "Deletes",
  input: z.strictObject({ document: documentRef }),
  action: ({ document }) => `delete document "${document}"`,
  ...planned(planDocumentDeletion),
});
