import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { getDocument } from "../operations/documents";
import { documentRef } from "./inputs";

export const getDocumentTool = defineLinearTool({
  name: "linear_get_document",
  description: "Read one Linear document, in Markdown.",
  effect: "read",
  input: z.strictObject({ document: documentRef }),
  run: ({ document }, { client }) => getDocument(client, document),
});
