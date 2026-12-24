import { z } from "zod";
import { browseLibrary } from "../operations/library";
import { defineSonosTool } from "../sonos-tool";
import { category, paging, text } from "./inputs";

export const browseLibraryTool = defineSonosTool({
  name: "sonos_browse_library",
  description:
    "Browse the music library Sonos plays from a computer or network drive.",
  effect: "read",
  input: z.strictObject({
    category,
    id: text()
      .optional()
      .describe(
        "The id of an item from an earlier answer, to see what's in it.",
      ),
    ...paging,
  }),
  run: ({ category, id, ...page }, client) =>
    browseLibrary(client, category, id, page),
});
