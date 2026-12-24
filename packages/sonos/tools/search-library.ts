import { z } from "zod";
import { searchLibrary } from "../operations/library";
import { defineSonosTool } from "../sonos-tool";
import { category, paging, text } from "./inputs";

export const searchLibraryTool = defineSonosTool({
  name: "sonos_search_library",
  description:
    "Search one part of the music library Sonos plays from a computer or network drive.",
  effect: "read",
  input: z.strictObject({
    category,
    query: text().describe("What to search for."),
    ...paging,
  }),
  run: ({ category, query, ...page }, client) =>
    searchLibrary(client, category, query, page),
});
