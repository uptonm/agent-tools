import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listDocuments } from "../operations/documents";
import { limit, pageToken, projectRef, text } from "./inputs";

export const listDocumentsTool = defineLinearTool({
  name: "linear_list_documents",
  description:
    "List Linear documents with where they belong, most recently updated first.",
  effect: "read",
  input: z.strictObject({
    query: text().optional().describe("Only with this in the title."),
    project: projectRef.optional(),
    limit: limit(30),
    pageToken,
  }),
  run: (input, { client }) => listDocuments(client, input),
});
